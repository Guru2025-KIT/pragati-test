package com.pragati;
import com.pragati.Db.Question;
import java.io.*;
import java.util.*;
import org.apache.poi.ss.usermodel.*;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

@RestController @RequestMapping("/api/admin/excel")
public class Excel {
  static final String[] COLS = {"Question Number","Question","Option A","Option B","Option C","Option D","Correct Answer"};

  @GetMapping("/template") byte[] template() throws IOException {
    try (var wb = new XSSFWorkbook(); var out = new ByteArrayOutputStream()) {
      var row = wb.createSheet("Questions").createRow(0);
      for (int i = 0; i < COLS.length; i++) row.createCell(i).setCellValue(COLS[i]);
      wb.write(out); return out.toByteArray();
    }
  }

  // parses only; nothing is saved until the faculty member publishes
  @PostMapping Map<String,Object> parse(@RequestParam("file") MultipartFile file) {
    var list = new ArrayList<Question>(); var errors = new ArrayList<String>(); var f = new DataFormatter();
    try (var wb = new XSSFWorkbook(file.getInputStream())) {
      var sheet = wb.getSheetAt(0); var head = sheet.getRow(0);
      for (int i = 0; i < COLS.length; i++)
        if (head == null || !f.formatCellValue(head.getCell(i)).trim().equalsIgnoreCase(COLS[i])) errors.add("Missing column: " + COLS[i]);
      if (errors.isEmpty()) for (int r = 1; r <= sheet.getLastRowNum(); r++) {
        var row = sheet.getRow(r); if (row == null) continue;
        String[] v = new String[7];
        for (int i = 0; i < 7; i++) v[i] = f.formatCellValue(row.getCell(i)).trim();
        if (String.join("", v).isEmpty()) continue;
        v[6] = v[6].toUpperCase(Locale.ROOT);
        if (Arrays.stream(v).anyMatch(String::isEmpty) || !v[6].matches("[ABCD]")) { errors.add("Row " + (r + 1) + " skipped: missing value or invalid answer"); continue; }
        var q = new Question(); q.text = v[1]; q.a = v[2]; q.b = v[3]; q.c = v[4]; q.d = v[5]; q.correct = v[6]; list.add(q);
      }
    } catch (Exception e) { errors.add("Could not read the file. Upload a valid .xlsx file."); }
    return Map.of("questions", list, "errors", errors);
  }
}
