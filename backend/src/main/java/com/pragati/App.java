package com.pragati;
import com.nimbusds.jose.jwk.source.ImmutableSecret;
import com.pragati.Db.*;
import javax.crypto.spec.SecretKeySpec;
import java.util.List;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.*;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;
import org.springframework.security.authentication.BadCredentialsException;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationToken;
import org.springframework.security.web.SecurityFilterChain;

@SpringBootApplication
@EnableJpaRepositories(considerNestedRepositories = true)
@org.springframework.scheduling.annotation.EnableScheduling
public class App {
  public static void main(String[] a) { SpringApplication.run(App.class, a); }

  @Bean SecurityFilterChain chain(HttpSecurity h, Accounts accounts) throws Exception {
    return h.csrf(c -> c.disable())
      .authorizeHttpRequests(r -> r.requestMatchers("/api/auth/change-password").authenticated()
        .requestMatchers("/api/admin/faculty/**").hasRole("ADMIN")
        .requestMatchers("/api/admin/**").hasAnyRole("ADMIN", "FACULTY").anyRequest().permitAll())
      // role is read from the database, so removed accounts lose access immediately
      .oauth2ResourceServer(o -> o.jwt(j -> j.jwtAuthenticationConverter(jwt -> {
        var u = accounts.findById(jwt.getSubject()).orElseThrow(() -> new BadCredentialsException("Account removed"));
        return new JwtAuthenticationToken(jwt, List.of(new SimpleGrantedAuthority("ROLE_" + u.role)), u.username);
      }))).build();
  }
  @Bean SecretKeySpec key(@Value("${jwt.secret}") String s) {
    if (s.length() < 32) throw new IllegalStateException("JWT_SECRET must be at least 32 characters");
    return new SecretKeySpec(s.getBytes(), "HmacSHA256");
  }
  @Bean JwtEncoder encoder(SecretKeySpec k) { return new NimbusJwtEncoder(new ImmutableSecret<>(k)); }
  @Bean JwtDecoder decoder(SecretKeySpec k) { return NimbusJwtDecoder.withSecretKey(k).macAlgorithm(MacAlgorithm.HS256).build(); }
  @Bean BCryptPasswordEncoder passwords() { return new BCryptPasswordEncoder(); }

  @Bean CommandLineRunner firstAdmin(Accounts accounts, BCryptPasswordEncoder enc, @Value("${admin.email}") String email, @Value("${admin.password}") String p) {
    return args -> {
      // accounts without an email address (from older versions) can no longer sign in, so remove them
      accounts.findAll().stream().filter(u -> !u.username.contains("@")).forEach(u -> accounts.delete(u));
      String id = email.trim().toLowerCase();
      if (accounts.existsById(id)) return;
      var u = new Account(); u.username = id; u.fullName = "Administrator"; u.role = "ADMIN"; u.passwordHash = enc.encode(p); accounts.save(u);
    };
  }
}
