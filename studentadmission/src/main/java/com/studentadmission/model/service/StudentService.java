
package com.studentadmission.model.service;

import java.util.List;
import java.util.Map;

import org.springframework.web.multipart.MultipartFile;

import com.studentadmission.model.entity.DeletedStudent;
import com.studentadmission.model.entity.Student;

public interface StudentService {
    boolean validateAndAcceptFile(MultipartFile file);
    String processWithGemini(List<Student> existingStudents, List<DeletedStudent> deletedStudents, List<Map<String, String>> newRecords);
    List<Student> getAllStudents();
    List<Map<String, String>> parseFile(MultipartFile file);
}
