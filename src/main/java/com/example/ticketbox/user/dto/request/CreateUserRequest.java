package com.example.ticketbox.user.dto.request;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.validator.constraints.Length;

@Getter
@Builder
@AllArgsConstructor
@NoArgsConstructor
public class CreateUserRequest {
    @Length(min = 3, max = 30, message = "Username must be 3–30 characters")
    @NotBlank
    private String username;

    @Email
    @NotBlank
    @Length(max = 255)
    private String email;

    @Length(min = 8, max = 64, message = "Password must be 8–64 characters")
    @NotBlank
    private String password;
}
