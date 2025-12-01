package com.studentadmission.controller;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.studentadmission.model.entity.DeletedStudent;
import com.studentadmission.model.entity.Student;
import com.studentadmission.model.repository.DeletedStudentRepo;
import com.studentadmission.model.repository.StudentRepo;
import com.studentadmission.model.service.StudentService;
@RestController
@RequestMapping("/api/students")
public class StudentController {

    @Autowired
    private StudentService studentService;

    @Autowired
    private StudentRepo studentRepo;

    @Autowired
    private DeletedStudentRepo deletedStudentRepo;
    /**
     * Validate and accept file
     */
    @PostMapping("/upload")
    public ResponseEntity<Map<String, Object>> uploadFile(@RequestParam("file") MultipartFile file) {
        boolean isAccepted = studentService.validateAndAcceptFile(file);

        Map<String, Object> response = new HashMap<>();
        if (isAccepted) {
            response.put("status", "ACCEPTED");
            response.put("reason", "File passed validation");
        } else {
            response.put("status", "REJECTED");
            response.put("reason", "File rejected due to validation errors");
        }

        return ResponseEntity.ok(response);
    }

    /**
     * Apply patterns with Gemini and check thresholds
     */
    @PostMapping("/process")
    public ResponseEntity<Map<String, Object>> processRecords(@RequestParam("file") MultipartFile file) {
        try {
            // ✅ Parse file into records
            List<Map<String, String>> newRecords = studentService.parseFile(file);

            // ✅ Fetch existing records from DB
            List<Student> existingStudents = studentRepo.findAll();
            List<DeletedStudent> deletedStudents = deletedStudentRepo.findAll();

            // ✅ Call Gemini logic
            String resultJson = studentService.processWithGemini(existingStudents, deletedStudents, newRecords);

            // ✅ Convert JSON string to Map for proper response
            Map<String, Object> resultMap = new ObjectMapper().readValue(resultJson, Map.class);

            return ResponseEntity.ok(resultMap);
        } catch (Exception e) {
            return ResponseEntity.status(HttpStatus.INTERNAL_SERVER_ERROR)
                    .body(Map.of("error", "Processing failed: " + e.getMessage()));
        }
    }


    
    @GetMapping("/view")
    public ResponseEntity<List<Student>> getAllStudents() {
        List<Student> students = studentService.getAllStudents();
        return ResponseEntity.ok(students);
    }
}
