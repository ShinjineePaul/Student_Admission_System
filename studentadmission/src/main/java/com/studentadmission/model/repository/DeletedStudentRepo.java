package com.studentadmission.model.repository;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import com.studentadmission.model.entity.DeletedStudent;

@Repository
public interface DeletedStudentRepo extends JpaRepository<DeletedStudent, Long> {
    DeletedStudent findBySid(String sid);
}
