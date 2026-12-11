package com.doms.doms.dto;

import com.doms.doms.entity.Role;
import lombok.Data;

@Data
public class UpdateUserRequest {

    private String fullName;
    private String email;
    private Role role;
    private boolean enabled;
    private String contactNumber;
    private String jobTitle;
    private String department;
    private String address;
    private String currentPlan;
    private Integer documentLimit;
    private Long planId;
    private java.time.LocalDate startDate;
    private java.time.LocalDate endDate;
}
