package com.studentadmission;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.persistence.autoconfigure.EntityScan;
import org.springframework.data.jpa.repository.config.EnableJpaRepositories;

@SpringBootApplication
@EntityScan(basePackages = "com.studentadmission.model.entity")
@EnableJpaRepositories(basePackages = "com.studentadmission.model.repository")

public class StudentadmissionApplication {

	public static void main(String[] args) {
		SpringApplication.run(StudentadmissionApplication.class, args);
	}

}
