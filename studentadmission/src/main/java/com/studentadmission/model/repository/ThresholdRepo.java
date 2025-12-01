package com.studentadmission.model.repository;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;
import com.studentadmission.model.entity.Threshold;

@Repository
public interface ThresholdRepo extends JpaRepository<Threshold, Long> {
    Threshold findByOperationType(Threshold.OperationType operationType);
}
