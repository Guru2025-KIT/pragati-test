package com.pragati;
import com.pragati.Db.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.Authentication;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController @RequestMapping("/api")
public class Auth {
  static final String STRONG = "^(?=.*[A-Za-z])(?=.*\\d).{8,64}$";
  static final String WEAK = "must be 8-64 characters with letters and numbers";
  private final Accounts accounts; private final BCryptPasswordEncoder enc; private final JwtEncoder jwt;
  private final Map<String,long[]> fails = new ConcurrentHashMap<>();   // email -> {failed count, locked until (ms)}
  Auth(Accounts a, BCryptPasswordEncoder e, JwtEncoder j) { accounts=a; enc=e; jwt=j; }
  record Login(@NotBlank @Email String email, @NotBlank String password, @NotBlank String role) {}
  record NewFaculty(@NotBlank String fullName, @NotBlank @Email String email, @Pattern(regexp=STRONG, message=WEAK) String password) {}
  record Reset(@Pattern(regexp=STRONG, message=WEAK) String password) {}
  record Change(@NotBlank String current, @Pattern(regexp=STRONG, message=WEAK) String next) {}
  static ResponseStatusException err(HttpStatus s, String m) { return new ResponseStatusException(s, m); }

  // Only accounts created by the admin can sign in. There is no sign-up endpoint.
  @PostMapping("/auth/login") Map<String,Object> login(@Valid @RequestBody Login in) {
    String email = in.email().trim().toLowerCase();
    if (fails.size() > 10000) fails.clear();
    long[] f = fails.computeIfAbsent(email, k -> new long[2]);
    if (f[1] > System.currentTimeMillis()) throw err(HttpStatus.TOO_MANY_REQUESTS, "Too many failed attempts. Try again in 10 minutes.");
    var u = accounts.findById(email).filter(x -> enc.matches(in.password(), x.passwordHash)).orElse(null);
    if (u == null) {
      if (++f[0] >= 5) { f[0] = 0; f[1] = System.currentTimeMillis() + 10 * 60_000; }
      throw err(HttpStatus.UNAUTHORIZED, "Invalid email or password");
    }
    f[0] = 0;
    if (!u.role.equals(in.role())) throw err(HttpStatus.FORBIDDEN, "This is a " + u.role.toLowerCase() + " account. Select the " + u.role.toLowerCase() + " tab to sign in.");
    var now = Instant.now();
    var claims = JwtClaimsSet.builder().subject(u.username).issuedAt(now).expiresAt(now.plus(Duration.ofHours(4))).build();
    var token = jwt.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims)).getTokenValue();
    return Map.of("token", token, "role", u.role, "name", Objects.toString(u.fullName, u.username), "mustChange", u.mustChange);
  }
  @PostMapping("/auth/change-password") void change(@Valid @RequestBody Change in, Authentication me) {
    var u = accounts.findById(me.getName()).orElseThrow(() -> err(HttpStatus.UNAUTHORIZED, "Account not found"));
    if (!enc.matches(in.current(), u.passwordHash)) throw err(HttpStatus.FORBIDDEN, "Current password is incorrect");
    if (in.current().equals(in.next())) throw err(HttpStatus.BAD_REQUEST, "Choose a different password");
    u.passwordHash = enc.encode(in.next()); u.mustChange = false; accounts.save(u);
  }

  // admin-only (see App.java): faculty onboarding
  @GetMapping("/admin/faculty") List<Map<String,String>> list() {
    return accounts.findAll().stream().filter(u -> u.role.equals("FACULTY"))
      .map(u -> Map.of("email", u.username, "fullName", Objects.toString(u.fullName, ""))).toList();
  }
  @PostMapping("/admin/faculty") void add(@Valid @RequestBody NewFaculty in) {
    String email = in.email().trim().toLowerCase();
    if (accounts.existsById(email)) throw err(HttpStatus.CONFLICT, "An account with this email already exists");
    var u = new Account(); u.username = email; u.fullName = in.fullName().trim(); u.role = "FACULTY"; u.mustChange = true;
    u.passwordHash = enc.encode(in.password()); accounts.save(u);
  }
  @PostMapping("/admin/faculty/{email}/reset") void reset(@PathVariable String email, @Valid @RequestBody Reset in) {
    var u = accounts.findById(email.toLowerCase()).filter(x -> x.role.equals("FACULTY")).orElseThrow(() -> err(HttpStatus.NOT_FOUND, "Faculty not found"));
    u.passwordHash = enc.encode(in.password()); u.mustChange = true; accounts.save(u);
  }
  @DeleteMapping("/admin/faculty/{email}") void remove(@PathVariable String email) {
    accounts.findById(email.toLowerCase()).filter(u -> u.role.equals("FACULTY")).ifPresent(u -> accounts.delete(u));
  }
}
