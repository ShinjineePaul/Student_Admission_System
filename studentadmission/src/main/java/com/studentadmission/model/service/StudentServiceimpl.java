package com.studentadmission.model.service;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;
import org.springframework.web.reactive.function.client.WebClient;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.studentadmission.model.entity.DeletedStudent;
import com.studentadmission.model.entity.Student;
import com.studentadmission.model.entity.Threshold;
import com.studentadmission.model.exception.CustomException;
import com.studentadmission.model.repository.DeletedStudentRepo;
import com.studentadmission.model.repository.StudentRepo;
import com.studentadmission.model.repository.ThresholdRepo;

import jakarta.transaction.Transactional;

@Service
public class StudentServiceimpl implements StudentService {

    @Value("${gemini.api.key}")
    private String geminiApiKey;

    @Autowired
    private StudentRepo studentRepo;

    @Autowired
    private DeletedStudentRepo deletedStudentRepo;

    @Autowired
    private ThresholdRepo thresholdRepo;

    private final ObjectMapper mapper = new ObjectMapper();

    @Override
    public boolean validateAndAcceptFile(MultipartFile file) {
        List<String> allRecords = new ArrayList<>();
        List<String> invalidRecords = new ArrayList<>();

        try (BufferedReader reader = new BufferedReader(
                new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
            String line;
            while ((line = reader.readLine()) != null) {
                allRecords.add(line);
                if (!isValidRecord(line)) {
                    invalidRecords.add(line);
                }
            }
        } catch (Exception e) {
            throw new RuntimeException("Error reading file: " + e.getMessage());
        }

        int totalRecords = allRecords.size();
        if (totalRecords == 0)
            return false;

        double errorPercentage = (invalidRecords.size() * 100.0) / totalRecords;
        return errorPercentage <= 50.0;
    }

    private boolean isValidRecord(String line) {
        String[] parts = line.trim().split(",");
        if (parts.length != 4)
            return false;

        String sid = parts[0];
        String studentName = parts[1];
        String deptName = parts[2];
        String operation = parts[3];

        return sid.matches("\\d+") &&
                studentName.matches("[A-Za-z ]+") &&
                isValidDepartment(deptName) &&
                isValidOperation(operation);
    }

    private boolean isValidDepartment(String dept) {
        return switch (dept.toUpperCase()) {
            case "CSE", "IT", "ECE", "EE", "AEIE", "MECH", "CHEM", "CIVIL", "AIML" -> true;
            default -> false;
        };
    }

    private boolean isValidOperation(String op) {
        return op.equalsIgnoreCase("Insertion") || op.equalsIgnoreCase("Deletion");
    }

    
@Override
public List<Map<String, String>> parseFile(MultipartFile file) {
    List<Map<String, String>> records = new ArrayList<>();
    try (BufferedReader reader = new BufferedReader(new InputStreamReader(file.getInputStream(), StandardCharsets.UTF_8))) {
        String line;
        while ((line = reader.readLine()) != null) {
            String[] parts = line.trim().split(",");
            if (parts.length == 4) {
                String sid = parts[0].trim();
                String studentName = parts[1].trim();
                String department = parts[2].trim();
                String operation = parts[3].trim();

                // ✅ Integrity checks
                if (sid.matches("\\d+") &&
                    studentName.matches("[A-Za-z ]+") &&
                    isValidDepartment(department) &&
                    isValidOperation(operation)) {

                    Map<String, String> record = new HashMap<>();
                    record.put("sid", sid);
                    record.put("studentName", studentName);
                    record.put("department", department);
                    record.put("operation", operation.toUpperCase());
                    records.add(record);
                }
            }
        }
    } catch (Exception e) {
        throw new RuntimeException("Error parsing file: " + e.getMessage());
    }
    return records;
}


private String extractJsonFromGemini(Map<String, Object> rawResponse) {
    // Get candidates
    List<Map<String, Object>> candidates = (List<Map<String, Object>>) rawResponse.get("candidates");
    if (candidates == null || candidates.isEmpty()) {
        throw new CustomException("Gemini returned no candidates.");
    }

    // Get text from first candidate
    Map<String, Object> content = (Map<String, Object>) candidates.get(0).get("content");
    List<Map<String, Object>> parts = (List<Map<String, Object>>) content.get("parts");
    String text = (String) parts.get(0).get("text");

    // Remove markdown fences
    text = text.replace("```json", "").replace("```", "").trim();

    // Extract JSON starting from first '{'
    int startIndex = text.indexOf("{");
    if (startIndex > -1) {
        text = text.substring(startIndex);
    }

    if (!text.startsWith("{")) {
        throw new CustomException("Gemini response is not valid JSON: " + text);
    }

    return text;
}


@Override
@Transactional
public String processWithGemini(List<Student> existingStudents, List<DeletedStudent> deletedStudents, List<Map<String, String>> newRecords) {
    try {
        // Convert tables and new records to JSON
        String existingJson = mapper.writeValueAsString(existingStudents);
        String deletedJson = mapper.writeValueAsString(deletedStudents);
        String newJson = mapper.writeValueAsString(newRecords);
        // Build Gemini prompt
        String prompt = String.format("""
You are an expert in student admission record processing. Apply these rules using two tables: Student (active students) and DeletedStudent (previously deleted students):

Rules:
1. DELETION:
   - If Student table contains sid AND department matches → normal deletion → remove from Student, add to DeletedStudent.
   - If Student table contains sid BUT department differs → INVALID_DELETION.
   - If Student table does NOT contain sid → INVALID_DELETION.
2. INSERTION:
   - If DeletedStudent table contains sid:
       - If department matches → REINSTATEMENT.
       - If department differs → REINSTATEMENT_AND_TRANSFER (remove from DeletedStudent, insert into Student with new department).
   - Else if Student table contains sid:
       - If same department → DUPLICATE (skip).
       - If different department → TRANSFER (update department in Student).
   - Else → normal insertion → add to Student.
3. REPEATITION:
   - If same operation and same department already exists in respective table → skip.
4. Department checks are mandatory for all cases.
5. INVALID_DELETION does NOT count in deletion count.

Return JSON:
{
  "updatedRecords": [
    {"sid": "", "studentName": "", "department": "", "operation": "", "patternType": ""}
  ],
  "patternCounts": {
    "TRANSFER": 0,
    "REINSTATEMENT": 0,
    "REINSTATEMENT_AND_TRANSFER": 0,
    "DUPLICATE": 0,
    "INVALID_DELETION": 0
  },
  "operationCounts": {
    "insertions": 0,
    "deletions": 0
  },
  "explanation": "Explain why file was accepted or rejected and summarize patterns."
}

Student Table:
%s

DeletedStudent Table:
%s

New Records:
%s
""", existingJson, deletedJson, newJson);

        // Call Gemini API
        Map<String, Object> body = Map.of("contents", List.of(Map.of("parts", List.of(Map.of("text", prompt)))));
        String responseJson = WebClient.builder()
                .baseUrl("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent")
                .defaultHeader("x-goog-api-key", geminiApiKey)
                .defaultHeader("Content-Type", MediaType.APPLICATION_JSON_VALUE)
                .build()
                .post()
                .bodyValue(body)
                .retrieve()
                .bodyToMono(String.class)
                .block();

        // Parse Gemini response
        Map<String, Object> rawResponse = mapper.readValue(responseJson, Map.class);
        String text = extractJsonFromGemini(rawResponse);
        Map<String, Object> responseMap = mapper.readValue(text, Map.class);

        // ✅ Safe fallback for missing keys
        Map<String, Object> patternCounts = (Map<String, Object>) responseMap.get("patternCounts");
        Map<String, Object> operationCounts = (Map<String, Object>) responseMap.get("operationCounts");
        List<Map<String, Object>> updatedRecords = (List<Map<String, Object>>) responseMap.get("updatedRecords");

        if (operationCounts == null) {
            operationCounts = Map.of("insertions", 0, "deletions", 0);
        }
        if (patternCounts == null) {
            patternCounts = Map.of(
                "TRANSFER", 0,
                "REINSTATEMENT", 0,
                "REINSTATEMENT_AND_TRANSFER", 0,
                "DUPLICATE", 0,
                "INVALID_DELETION", 0
            );
        }
        if (updatedRecords == null) {
            updatedRecords = List.of();
        }

        int insertionCount = (int) operationCounts.getOrDefault("insertions", 0);
        int deletionCount = (int) operationCounts.getOrDefault("deletions", 0);
        int totalRecords = newRecords.size();

        // ✅ Threshold validation
        Threshold insertionThresholdObj = thresholdRepo.findByOperationType(Threshold.OperationType.INSERTION);
        Threshold deletionThresholdObj = thresholdRepo.findByOperationType(Threshold.OperationType.DELETION);

        double allowedInsertions = (insertionThresholdObj.getThresholdLimit() / 100.0) * totalRecords;
        double allowedDeletions = (deletionThresholdObj.getThresholdLimit() / 100.0) * totalRecords;

        if (insertionCount > allowedInsertions || deletionCount > allowedDeletions) {
            return mapper.writeValueAsString(Map.of(
                    "status", "REJECTED",
                    "reason", "Threshold exceeded",
                    "details", Map.of(
                            "insertions", insertionCount,
                            "deletions", deletionCount,
                            "allowedInsertions", (int) allowedInsertions,
                            "allowedDeletions", (int) allowedDeletions,
                            "totalRecords", totalRecords
                    )
            ));
        }

        // ✅ If no records to save
        if (updatedRecords.isEmpty()) {
            return mapper.writeValueAsString(Map.of(
                "status", "ACCEPTED",
                "operationCounts", operationCounts,
                "patternCounts", patternCounts,
                "explanation", "No new records added. All were duplicates or invalid."
            ));
        }

        // ✅ Apply DB operations
        for (Map<String, Object> record : updatedRecords) {
            String sid = (String) record.get("sid");
            String studentName = (String) record.get("studentName");
            String dept = (String) record.get("department");
            String op = (String) record.get("operation");
            String patternType = (String) record.get("patternType");

            Student.Department department = Student.Department.valueOf(dept.toUpperCase());

            switch (patternType.toUpperCase()) {
                case "TRANSFER" -> {
                    Student existing = studentRepo.findBySid(sid);
                    if (existing != null) {
                        existing.setDepartment(department);
                        studentRepo.save(existing);
                    }
                }
                
                
            case "REINSTATEMENT", "REINSTATEMENT_AND_TRANSFER" -> {   
            DeletedStudent deleted = deletedStudentRepo.findBySid(sid);
                        if (deleted != null) {
                            if (deleted.getDepartment().name().equalsIgnoreCase(department.name())) {
                                // ✅ Normal reinstatement
                            } else  if(!deleted.getDepartment().name().equalsIgnoreCase(department.name())){
                                // ✅ Reinstatement AND Transfer
                            }
                            // ✅ Remove from DeletedStudent and add to Student
                            deletedStudentRepo.delete(deleted);
                            studentRepo.save(new Student(null, sid, studentName, department));
                            }
                        }

                case "DUPLICATE", "INVALID_DELETION" -> {
                    // Skip adding
                }
                default -> {
                    if ("INSERTION".equalsIgnoreCase(op)) {
                        studentRepo.save(new Student(null, sid, studentName, department));
                    } else if ("DELETION".equalsIgnoreCase(op)) {
                        Student existing = studentRepo.findBySid(sid);
                        if (existing != null && existing.getDepartment() == department) {
                            DeletedStudent.Department deletedDept = DeletedStudent.Department.valueOf(department.name());
                            deletedStudentRepo.save(new DeletedStudent(null, sid, studentName, deletedDept));
                            studentRepo.delete(existing);
                        }
                    }
                }
            }
        }

        return mapper.writeValueAsString(Map.of(
                "status", "ACCEPTED",
                "operationCounts", operationCounts,
                "patternCounts", patternCounts,
                "explanation", responseMap.getOrDefault("explanation", "Processed successfully.")
        ));

    } catch (Exception e) {
        // ✅ Safe error handling
        Map<String, Object> errorDetails = new HashMap<>();
        errorDetails.put("error", e.getMessage() != null ? e.getMessage() : "Unknown error");

        Map<String, Object> response = new HashMap<>();
        response.put("status", "REJECTED");
        response.put("reason", "Gemini response parsing failed");
        response.put("details", errorDetails);

        try {
            return mapper.writeValueAsString(response);
        } catch (Exception jsonException) {
            return "{\"status\":\"REJECTED\",\"reason\":\"Gemini response parsing failed\",\"details\":{\"error\":\""
                    + (e.getMessage() != null ? e.getMessage() : "Unknown error") + "\"}}";
        }
    }
}


    public List<Student> getAllStudents() {
        return studentRepo.findAll();
    }

}
