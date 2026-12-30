package com.pragati;
import com.pragati.Db.*;
import jakarta.validation.Valid;
import jakarta.validation.constraints.*;
import java.time.*;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.*;
import org.springframework.security.core.Authentication;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.server.ResponseStatusException;

@RestController @RequestMapping("/api")
public class Api {
  private final Quizzes quizzes; private final Questions questions; private final Attempts attempts; private final Events events;
  Api(Quizzes a, Questions b, Attempts c, Events d) { quizzes=a; questions=b; attempts=c; events=d; }

  record NewQuiz(@Valid @NotNull Quiz quiz, @Valid @NotEmpty List<Question> questions) {}
  record Student(@NotBlank String name, @NotBlank String rollNo, @NotBlank String prn, @NotBlank String branch, @NotBlank String division, String accessCode) {}
  record Action(Long questionId, String answer, Integer index) {}

  static ResponseStatusException fail(String m) { return new ResponseStatusException(HttpStatus.CONFLICT, m); }
  @ExceptionHandler(ResponseStatusException.class) ResponseEntity<?> err(ResponseStatusException e) {
    return ResponseEntity.status(e.getStatusCode()).body(Map.of("message", e.getReason()));
  }
  @ExceptionHandler(DataIntegrityViolationException.class) ResponseEntity<?> dup() {
    return ResponseEntity.status(409).body(Map.of("message", "Duplicate or invalid data"));
  }

  @PostMapping("/admin/quizzes") @Transactional Quiz publish(@Valid @RequestBody NewQuiz n, Authentication me) {
    Quiz q = n.quiz();
    if (!q.endAt.isAfter(q.startAt)) throw fail("End time must be after start time");
    if (q.id == null) { q.owner = me.getName(); q.code = UUID.randomUUID().toString().substring(0, 13); }
    else { Quiz old = editable(q.id, me); q.owner = old.owner; q.code = old.code; questions.deleteAll(questions.findByQuizId(old.id)); }
    if ("NORMAL".equals(q.quizMode)) q.quizMode = "NORMAL";
    else { q.quizMode = "TIMED"; if (q.secondsPerQuestion < 1) throw fail("Timed mode needs at least 1 second per question. Set a time, or switch to Normal quiz mode."); }
    q = quizzes.save(q);
    Long quizId = q.id;
    for (Question x : n.questions()) { x.id = null; x.quizId = quizId; if ("NORMAL".equals(q.quizMode)) x.seconds = null; questions.save(x); }
    return q;
  }
  Quiz editable(Long id, Authentication me) {
    Quiz q = quizzes.findById(id).filter(x -> canSee(x, me)).orElseThrow(() -> fail("Quiz not available to you"));
    if (!attempts.findByQuizId(id).isEmpty()) throw fail("Students have already attempted this quiz, so it is locked");
    return q;
  }
  @GetMapping("/admin/quizzes/{id}/questions") List<Question> questionsOf(@PathVariable Long id, Authentication me) {
    if (!quizzes.findById(id).map(q -> canSee(q, me)).orElse(false)) throw fail("Quiz not available to you");
    return questions.findByQuizId(id).stream().sorted(Comparator.comparing((Question x) -> x.id)).toList();
  }
  @DeleteMapping("/admin/quizzes/{id}") @Transactional void delete(@PathVariable Long id, Authentication me) {
    Quiz q = editable(id, me); questions.deleteAll(questions.findByQuizId(id)); quizzes.delete(q);
  }
  // Student's own result, available only after the attempt is submitted and only with that attempt's private token.
  @GetMapping("/attempts/{token}/result") @Transactional Map<String,Object> result(@PathVariable String token) {
    Attempt a = attempts.findByToken(token).orElseThrow(() -> fail("Attempt not found"));
    Quiz q = quizzes.findById(a.quizId).orElseThrow();
    Instant now = Instant.now();
    if (a.submittedAt == null) {
      if (now.isBefore(a.deadline)) throw fail("The quiz is still in progress");
      finish(a, q, a.deadline, "Time expired");
    }
    Map<Long,Question> byId = new HashMap<>();
    questions.findByQuizId(q.id).forEach(x -> byId.put(x.id, x));
    Instant opensAnswers = q.endAt.plus(Duration.ofMinutes(q.durationMin));   // everyone has finished by then
    boolean visible = !"AFTER_CLOSE".equals(q.resultMode) || now.isAfter(opensAnswers);
    List<Map<String,Object>> rows = new ArrayList<>();
    Map<String,int[]> sections = new LinkedHashMap<>();
    int n = 0;
    for (String sid : a.questionOrder.split(",")) {
      Question x = byId.get(Long.valueOf(sid)); n++;
      String ans = a.answers.get(x.id);
      String st = ans == null ? "skip" : ans.equals(x.correct) ? "ok" : "bad";
      int[] sc = sections.computeIfAbsent(Objects.toString(x.section, ""), k -> new int[2]);
      sc[1]++; if (st.equals("ok")) sc[0]++;
      if (visible) {
        Map<String,Object> row = new HashMap<>();
        row.put("number", n); row.put("section", Objects.toString(x.section, "")); row.put("text", x.text);
        row.put("A", x.a); row.put("B", x.b); row.put("C", x.c); row.put("D", x.d);
        row.put("chosen", ans == null ? "" : ans); row.put("correct", x.correct); row.put("status", st);
        row.put("late", a.timedOutIds.contains(x.id));
        rows.add(row);
      }
    }
    List<Map<String,Object>> secList = new ArrayList<>();
    sections.forEach((k, v) -> { if (!k.isEmpty()) secList.add(Map.of("name", k, "correct", v[0], "total", v[1])); });
    var out = new HashMap<String,Object>();
    out.put("quiz", q.name); out.put("name", a.name); out.put("prn", a.prn); out.put("branch", a.branch); out.put("division", a.division); out.put("rollNo", a.rollNo);
    out.put("score", a.score); out.put("totalMarks", n * q.marks); out.put("correct", a.correct); out.put("wrong", a.wrong); out.put("unattempted", a.unattempted);
    out.put("minutes", Math.round(Duration.between(a.startedAt, a.submittedAt).toSeconds() / 6.0) / 10.0);
    out.put("endedBy", a.submitReason == null ? "" : a.submitReason);
    out.put("sections", secList); out.put("detailsVisible", visible); out.put("detailsAt", opensAnswers); out.put("questions", rows);
    return out;
  }
  @GetMapping("/health") String health() { return "ok"; }   // for uptime monitors
  @GetMapping("/admin/stats") Map<String,Object> stats(Authentication me) {
    var ids = quizzes.findAll().stream().filter(q -> canSee(q, me)).map(q -> q.id).toList();
    var mine = attempts.findAll().stream().filter(a -> ids.contains(a.quizId)).toList();
    List<Map<String,Object>> recent = new ArrayList<>();
    mine.stream().filter(a -> a.submittedAt != null).sorted(Comparator.comparing((Attempt a) -> a.submittedAt).reversed()).limit(5)
      .forEach(a -> recent.add(Map.of("name", a.name, "prn", a.prn, "score", a.score, "at", a.submittedAt)));
    return Map.of("attempts", mine.size(), "recent", recent);
  }
  List<Map<String,Object>> eventRows(List<AttemptEvent> evs, Map<Long,Quiz> quizById) {
    Map<Long,Attempt> att = new HashMap<>();
    attempts.findAllById(evs.stream().map(e -> e.attemptId).distinct().toList()).forEach(a -> att.put(a.id, a));
    List<Map<String,Object>> out = new ArrayList<>();
    for (AttemptEvent e : evs) {
      Attempt a = att.get(e.attemptId); if (a == null) continue;
      Quiz z = quizById.get(a.quizId);
      Map<String,Object> r = new HashMap<>();
      r.put("id", e.id); r.put("kind", e.kind); r.put("at", e.happenedAt); r.put("attemptId", a.id);
      r.put("name", a.name); r.put("prn", a.prn); r.put("rollNo", a.rollNo); r.put("branch", a.branch); r.put("division", a.division);
      r.put("quiz", z == null ? "" : z.name); r.put("quizId", a.quizId);
      out.add(r);
    }
    return out;
  }
  // Near real-time alerts: the dashboard polls this every few seconds. Only quizzes created by the signed-in user.
  @GetMapping("/admin/alerts") Map<String,Object> alerts(@RequestParam(defaultValue = "-1") long since, Authentication me) {
    Map<Long,Quiz> mine = new HashMap<>();
    quizzes.findAll().forEach(q -> { if (me.getName().equals(q.owner)) mine.put(q.id, q); });
    List<Long> aids = mine.isEmpty() ? List.of() : attempts.idsByQuizIds(mine.keySet());
    List<AttemptEvent> evs = aids.isEmpty() ? List.of() : events.findByAttemptIdInAndIdGreaterThanOrderByIdAsc(aids, Math.max(since, 0L));
    long max = Math.max(since, 0L);
    for (AttemptEvent e : evs) max = Math.max(max, e.id);
    Map<String,Object> out = new HashMap<>();
    out.put("latest", max); out.put("events", since < 0 ? List.of() : eventRows(evs, mine));
    return out;
  }
  // Permanent malpractice history (stays available after the quiz ends). Faculty see their own quizzes, admins see all.
  @GetMapping("/admin/activity") List<Map<String,Object>> activity(@RequestParam(required = false) Long quizId, Authentication me) {
    Map<Long,Quiz> vis = new HashMap<>();
    quizzes.findAll().forEach(q -> { if (canSee(q, me) && (quizId == null || q.id.equals(quizId))) vis.put(q.id, q); });
    List<Long> aids = vis.isEmpty() ? List.of() : attempts.idsByQuizIds(vis.keySet());
    if (aids.isEmpty()) return List.of();
    return eventRows(events.findByAttemptIdInOrderByHappenedAtDesc(aids), vis);
  }
  @GetMapping("/admin/attempts/{id}/events") List<AttemptEvent> eventsOf(@PathVariable Long id, Authentication me) {
    Attempt a = attempts.findById(id).orElseThrow(() -> fail("Attempt not found"));
    if (!quizzes.findById(a.quizId).map(q -> canSee(q, me)).orElse(false)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not your quiz");
    return events.findByAttemptIdOrderByHappenedAtAsc(id);
  }
  @GetMapping("/admin/quizzes") List<Quiz> all(Authentication me) {
    return quizzes.findAll().stream().filter(q -> canSee(q, me)).toList();
  }
  static boolean canSee(Quiz q, Authentication me) {
    return me.getName().equals(q.owner) || me.getAuthorities().stream().anyMatch(r -> r.getAuthority().equals("ROLE_ADMIN"));
  }
  @GetMapping("/admin/quizzes/{id}/results") @Transactional List<Attempt> results(@PathVariable Long id, Authentication me) {
    if (!quizzes.findById(id).map(q -> canSee(q, me)).orElse(false)) throw new ResponseStatusException(HttpStatus.FORBIDDEN, "Not your quiz");
    Quiz quiz = quizzes.findById(id).orElseThrow();
    var list = attempts.findByQuizId(id);
    for (Attempt a : list) if (a.submittedAt == null && !Instant.now().isBefore(a.deadline)) finish(a, quiz, a.deadline, "Time expired");
    return list;
  }

  Quiz quiz(String code) { return quizzes.findByCode(code).filter(q -> q.published).orElseThrow(() -> fail("Quiz not found")); }

  @GetMapping("/public/{code}") Map<String,Object> info(@PathVariable String code) {
    Quiz q = quiz(code); int n = questions.findByQuizId(q.id).size();
    var info = new HashMap<String,Object>(Map.of("name", q.name, "startAt", q.startAt, "endAt", q.endAt, "durationMin", q.durationMin,
      "secondsPerQuestion", q.secondsPerQuestion, "marks", q.marks, "negative", q.negative,
      "maxSwitches", q.maxSwitches, "count", n, "totalMarks", n * q.marks));
    info.put("mode", "NORMAL".equals(q.quizMode) ? "NORMAL" : "TIMED");
    info.put("needsCode", q.accessCode != null && !q.accessCode.isBlank());
    return info;
  }

  @PostMapping("/public/{code}/start") @Transactional Map<String,String> start(@PathVariable String code, @Valid @RequestBody Student s) {
    Quiz q = quiz(code); Instant now = Instant.now();
    if (now.isBefore(q.startAt) || now.isAfter(q.endAt)) throw fail("Quiz is not open for starting now");
    String prn = s.prn().replaceAll("\\s", "").toUpperCase(Locale.ROOT);
    if (q.accessCode != null && !q.accessCode.isBlank() && !q.accessCode.equals(Objects.toString(s.accessCode(), "").trim())) throw fail("Incorrect quiz access code");
    if (attempts.existsByQuizIdAndPrn(q.id, prn)) throw fail("This PRN has already attempted the quiz");
    var groups = new LinkedHashMap<String,List<Long>>();
    questions.findByQuizId(q.id).stream().sorted(Comparator.comparing((Question x) -> x.id))
      .forEach(x -> groups.computeIfAbsent(Objects.toString(x.section, ""), k -> new ArrayList<>()).add(x.id));
    List<Long> ids = new ArrayList<>();
    groups.values().forEach(g -> { Collections.shuffle(g); ids.addAll(g); });
    Attempt a = new Attempt();
    a.quizId = q.id; a.prn = prn; a.name = s.name(); a.rollNo = s.rollNo(); a.branch = s.branch(); a.division = s.division();
    a.token = UUID.randomUUID().toString();
    a.questionOrder = String.join(",", ids.stream().map(String::valueOf).toList());
    a.startedAt = a.questionStartedAt = now; a.deadline = now.plus(Duration.ofMinutes(q.durationMin));
    attempts.saveAndFlush(a);
    return Map.of("token", a.token);
  }

  static Set<String> csv(String s) { return s == null || s.isBlank() ? new LinkedHashSet<>() : new LinkedHashSet<>(Arrays.asList(s.split(","))); }

  @PostMapping("/attempts/{token}/{op}") @Transactional Map<String,Object> act(@PathVariable String token, @PathVariable String op, @RequestBody Action in) {
    Attempt a = attempts.findByToken(token).orElseThrow(() -> fail("Attempt not found"));
    Quiz q = quizzes.findById(a.quizId).orElseThrow();
    String[] ids = a.questionOrder.split(",");
    Instant now = Instant.now();
    boolean timed = !"NORMAL".equals(q.quizMode);
    if (timed) {
      // catch up on expired timers; the overall deadline wins
      while (a.submittedAt == null) {
        Instant next = a.questionStartedAt.plusSeconds(limit(q, ids[a.position]));
        if (!now.isBefore(a.deadline)) finish(a, q, a.deadline, "Time expired");
        else if (!now.isBefore(next)) { a.timedOutIds.add(Long.valueOf(ids[a.position])); a.position++; a.questionStartedAt = next; if (a.position >= ids.length) finish(a, q, next, "All questions completed"); }
        else break;
      }
    } else if (a.submittedAt == null && !now.isBefore(a.deadline)) finish(a, q, a.deadline, "Time expired");
    if (a.submittedAt == null) {
      boolean valid = in.answer() != null && in.answer().matches("[ABCD]");
      if (timed) {
        boolean current = in.questionId() != null && in.questionId().toString().equals(ids[a.position]);
        if (current && valid && (op.equals("select") || op.equals("next"))) a.answers.put(in.questionId(), in.answer());
        if (current && op.equals("next") && a.answers.containsKey(in.questionId())) {
          a.position++; a.questionStartedAt = now;
          if (a.position >= ids.length) finish(a, q, now, "All questions completed");
        }
      } else {
        boolean known = in.questionId() != null && Arrays.asList(ids).contains(in.questionId().toString());
        if (known && valid && op.equals("answer")) a.answers.put(in.questionId(), in.answer());
        if (known && op.equals("clear")) a.answers.remove(in.questionId());
        if (known && op.equals("mark")) { Set<String> mk = csv(a.markedCsv); String id = in.questionId().toString(); if (!mk.remove(id)) mk.add(id); a.markedCsv = String.join(",", mk); }
        if (op.equals("goto") && in.index() != null && in.index() >= 0 && in.index() < ids.length) a.position = in.index();
        Set<String> seen = csv(a.visitedCsv); seen.add(ids[a.position]); a.visitedCsv = String.join(",", seen);
      }
      if (op.equals("switch")) { a.violations++; log(a, "TAB_SWITCH", now); if (a.violations > q.maxSwitches) { log(a, "AUTO_SUBMIT", now); finish(a, q, now, "Tab-switch limit exceeded"); } }
      if (op.equals("fullscreen")) { a.fullscreenExits++; log(a, "FULLSCREEN_EXIT", now); }
      if (op.equals("blocked")) { a.blockedActions++; log(a, "BLOCKED_ACTION", now); }
      if (op.equals("submit")) finish(a, q, now, "Submitted by student");
    }
    if (a.submittedAt != null) return Map.of("submitted", true);
    Question x = questions.findById(Long.valueOf(ids[a.position])).orElseThrow();
    long total = secs(now, a.deadline);
    long ql = timed ? Math.min(total, secs(now, a.questionStartedAt.plusSeconds(limit(q, ids[a.position])))) : total;
    var m = new HashMap<String,Object>(Map.of("submitted", false, "number", a.position + 1, "count", ids.length,
      "student", a.name, "quiz", q.name, "totalLeft", total, "questionLeft", ql));
    m.put("mode", timed ? "TIMED" : "NORMAL");
    m.put("violations", a.violations); m.put("maxSwitches", q.maxSwitches);
    m.put("selected", a.answers.getOrDefault(x.id, "")); m.put("section", Objects.toString(x.section, ""));
    m.put("question", Map.of("id", x.id, "text", x.text, "A", x.a, "B", x.b, "C", x.c, "D", x.d)); // no answer key
    if (timed) {
      List<String> history = new ArrayList<>();
      for (int i = 0; i < a.position; i++) {
        Long qid = Long.valueOf(ids[i]);
        history.add(a.timedOutIds.contains(qid) ? (a.answers.containsKey(qid) ? "late" : "skip") : "ok");
      }
      m.put("history", history);
    } else {
      Set<String> marked = csv(a.markedCsv), seen = csv(a.visitedCsv);
      List<String> palette = new ArrayList<>();
      for (String sid : ids) {
        boolean ans = a.answers.containsKey(Long.valueOf(sid)), mk = marked.contains(sid);
        palette.add(mk ? (ans ? "markedAns" : "marked") : ans ? "ok" : seen.contains(sid) ? "skip" : "new");
      }
      m.put("palette", palette); m.put("marked", marked.contains(ids[a.position]));
    }
    return m;
  }
  int limit(Quiz q, String questionId) {
    Integer own = questions.findById(Long.valueOf(questionId)).orElseThrow().seconds;
    return own != null ? own : q.secondsPerQuestion;
  }
  static long secs(Instant from, Instant to) { return (Duration.between(from, to).toMillis() + 999) / 1000; }

  void log(Attempt a, String kind, Instant at) { var e = new AttemptEvent(); e.attemptId = a.id; e.kind = kind; e.happenedAt = at; events.save(e); }
  void finish(Attempt a, Quiz q, Instant at, String reason) {
    a.submitReason = reason;
    a.submittedAt = at; a.correct = a.wrong = a.unattempted = 0;
    for (Question x : questions.findByQuizId(q.id)) {
      String ans = a.answers.get(x.id);
      if (ans == null) a.unattempted++; else if (ans.equals(x.correct)) a.correct++; else a.wrong++;
    }
    a.score = a.correct * q.marks - a.wrong * q.negative;
  }
}
