package com.pragati;
import java.util.Map;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.*;

@RestControllerAdvice
class Errors {
  @ExceptionHandler(MethodArgumentNotValidException.class) ResponseEntity<Map<String,String>> invalid(MethodArgumentNotValidException e) {
    var f = e.getBindingResult().getFieldError();
    String m = f == null ? "Invalid input" : f.getField() + ": " + f.getDefaultMessage();
    return ResponseEntity.badRequest().body(Map.of("message", m));
  }
}
