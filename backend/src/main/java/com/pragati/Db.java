package com.pragati;
import jakarta.persistence.*;
import jakarta.validation.constraints.*;
import java.time.Instant;
import java.util.*;
import org.springframework.data.jpa.repository.*;

public class Db {
  @Entity(name="Quiz") public static class Quiz {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    @Column(unique=true) public String code;
    public String owner;
    public String accessCode;
    public String resultMode;   // IMMEDIATE (default) or AFTER_CLOSE
    public boolean published;
    @NotBlank public String name;
    @NotNull public Instant startAt, endAt;
    @Min(1) public int durationMin;
    @Min(0) public int secondsPerQuestion;   // only used in TIMED mode
    public String quizMode;                   // TIMED (one-way, per-question timers) or NORMAL (free navigation)
    @Positive public double marks;
    @PositiveOrZero public double negative;
    @PositiveOrZero public int maxSwitches;
  }
  @Entity(name="Question") public static class Question {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    public Long quizId;
    public String section;
    @Min(1) public Integer seconds; // overrides the quiz default
    @NotBlank @Column(length=2000) public String text;
    @NotBlank public String a, b, c, d;
    @Pattern(regexp="[ABCD]") @NotNull public String correct;
  }
  @Entity(name="Attempt") @Table(uniqueConstraints=@UniqueConstraint(columnNames={"quizId","prn"}))
  public static class Attempt {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    public Long quizId;
    @com.fasterxml.jackson.annotation.JsonIgnore @Column(unique=true) public String token;
    public String prn, name, rollNo, branch, division;
    @Column(length=8000) public String questionOrder;
    public int position, violations, fullscreenExits, blockedActions, correct, wrong, unattempted;
    public double score; public String submitReason;
    @Column(length=4000) public String markedCsv, visitedCsv, committedCsv;   // NORMAL mode: question ids marked for review / visited
    public Instant startedAt, deadline, questionStartedAt, submittedAt, awaySince;
    @ElementCollection(fetch=FetchType.EAGER) public Map<Long,String> answers = new HashMap<>();
    @ElementCollection(fetch=FetchType.EAGER) public Set<Long> timedOutIds = new HashSet<>();
  }
  @Entity(name="Account") public static class Account {
    @Id public String username;
    public String passwordHash, role, fullName;
    public boolean mustChange;
  }
  public interface Accounts extends JpaRepository<Account,String> {}
  @Entity(name="AttemptEvent") @Table(indexes=@Index(columnList="attemptId")) public static class AttemptEvent {
    @Id @GeneratedValue(strategy=GenerationType.IDENTITY) public Long id;
    public Long attemptId;
    public String kind;
    public Instant happenedAt;
  }
  public interface Events extends JpaRepository<AttemptEvent,Long> { List<AttemptEvent> findByAttemptIdOrderByHappenedAtAsc(Long id);
    List<AttemptEvent> findByAttemptIdInOrderByHappenedAtDesc(Collection<Long> ids);
    List<AttemptEvent> findByAttemptIdInAndIdGreaterThanOrderByIdAsc(Collection<Long> ids, Long id); }
  public interface Quizzes extends JpaRepository<Quiz,Long> { Optional<Quiz> findByCode(String code); List<Quiz> findByOwner(String owner); }
  public interface Questions extends JpaRepository<Question,Long> { List<Question> findByQuizId(Long id); }
  public interface Attempts extends JpaRepository<Attempt,Long> {
    @org.springframework.data.jpa.repository.Query("select a.token from Attempt a where a.submittedAt is null and a.awaySince is not null") List<String> awayTokens();
    @Lock(LockModeType.PESSIMISTIC_WRITE) Optional<Attempt> findByToken(String token);
    List<Attempt> findByQuizId(Long id);
    boolean existsByQuizIdAndPrn(Long id, String prn);
    @org.springframework.data.jpa.repository.Query("select a.id from Attempt a where a.quizId in ?1") List<Long> idsByQuizIds(Collection<Long> quizIds);
  }
}
