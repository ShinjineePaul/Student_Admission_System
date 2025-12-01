package com.studentadmission.model.dto;
import java.util.*;
import com.studentadmission.model.entity.Student;
import lombok.Data;

@Data
public class StudentProcessRequest {
    private List<Student> existingRecords;
    private List<Map<String, String>> newRecords;
}
