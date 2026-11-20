package com.example.ticketbox.user.service;

import com.example.ticketbox.entity.Users;
import com.example.ticketbox.enums.UserRoles;
import com.example.ticketbox.user.dto.UserMapper;
import com.example.ticketbox.user.dto.request.CreateUserRequest;
import com.example.ticketbox.user.dto.request.FindManyRequest;
import com.example.ticketbox.user.dto.request.Pagination;
import com.example.ticketbox.user.dto.request.UpdateUserRequest;
import com.example.ticketbox.user.repository.UserRepository;
import com.example.ticketbox.utils.PageableConvert;
import jakarta.persistence.EntityNotFoundException;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Pageable;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;

@Service
@RequiredArgsConstructor
public class UserServiceImpl implements UserService {

    private final UserRepository userRepository;
    private final UserMapper userMapper;
    private final PasswordEncoder passwordEncoder;

    @Override
    public Users createUser(CreateUserRequest req) {
        if (!req.getUsername().equals(req.getUsername().strip())) {
            throw new IllegalArgumentException("Remove spaces at the start or end of the username.");
        }
        if (userRepository.findByUsername(req.getUsername()).isPresent()) {
            throw new IllegalStateException("This username is already taken");
        }
        if (req.getPassword().getBytes(StandardCharsets.UTF_8).length > 72) {
            throw new IllegalArgumentException("Password exceeds the 72-byte limit. Choose a shorter password.");
        }
        Users user = Users.builder()
                .username(req.getUsername())
                .email(req.getEmail())
                .password(passwordEncoder.encode(req.getPassword()))
                .role(UserRoles.USER)
                .build();
        return userRepository.save(user);
    }

    @Override
    public Users getUserById(Integer id) {

        return userRepository.findById(id)
            .orElseThrow(() ->
                new EntityNotFoundException("User not found"));
    }

    @Override
    public Users getUserByEmail(String email) {
        return userRepository.findByEmail(email);
    }

    @Override
    public Optional<Users> getUserByName(String name) { return userRepository.findByUsername(name); }

    @Override
    public List<Users> getUsers(
            FindManyRequest request,
            Pagination pagination
    ) {
        Pageable pageable = PageableConvert.toPageable(pagination);

        return userRepository.findAllByFilter(
                request.getUsername(),
                request.getName(),
                request.getRole(),
                pageable
        );
    }

    @Override
    public Users updateUser(Integer id, UpdateUserRequest req) {
        Users user = getUserById(id);
        userMapper.updateEntity(req, user);
        return userRepository.save(user);
    }

    @Override
    public Users updateUserRole(Integer id, UserRoles role) {
        Users user = getUserById(id);
        user.setRole(role);
        return userRepository.save(user);
    }
}
