package com.doms.doms.serviceImpl;

import com.doms.doms.dto.DocumentRequest;
import com.doms.doms.entity.*;
import com.doms.doms.repository.*;
import com.doms.doms.service.AuditService;
import com.doms.doms.service.FileStorageService;
import com.doms.doms.service.QuotaService;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockMultipartFile;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.context.SecurityContextHolder;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

import static org.junit.jupiter.api.Assertions.*;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.*;

class DocumentServiceImplQuotaTest {

    @AfterEach
    void clearSecurity() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void uploadReservesQuotaAndPurgeReleasesCurrentPeriodBytes() {
        DocumentRepository documents = mock(DocumentRepository.class);
        UserRepository users = mock(UserRepository.class);
        FileStorageService files = mock(FileStorageService.class);
        CategoryRepository categories = mock(CategoryRepository.class);
        DepartmentRepository departments = mock(DepartmentRepository.class);
        DocumentShareRepository shares = mock(DocumentShareRepository.class);
        DocumentNoteRepository notes = mock(DocumentNoteRepository.class);
        FolderRepository folders = mock(FolderRepository.class);
        DocumentVersionRepository versions = mock(DocumentVersionRepository.class);
        AuditService audit = mock(AuditService.class);
        QuotaService quota = mock(QuotaService.class);

        User user = User.builder()
                .id(1L)
                .fullName("Test User")
                .email("user@example.com")
                .role(Role.ROLE_USER)
                .build();
        SecurityContextHolder.getContext().setAuthentication(
                new UsernamePasswordAuthenticationToken("user@example.com", "pw"));
        when(users.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(users.findByEmailForUpdate("user@example.com")).thenReturn(Optional.of(user));
        when(categories.existsByNameIgnoreCaseAndUserIdAndDeletedAtIsNull("Invoices", 1L)).thenReturn(true);
        when(departments.existsByNameIgnoreCaseAndUserIdAndDeletedAtIsNull("Finance", 1L)).thenReturn(true);
        when(documents.findFirstByUploadedByAndContentHashAndDeletedAtIsNull(eq(user), any())).thenReturn(Optional.empty());
        when(files.saveFile(any())).thenReturn("https://cdn.example.com/doc.pdf");
        when(documents.saveAndFlush(any())).thenAnswer(inv -> {
            Document doc = inv.getArgument(0);
            doc.setId(42L);
            return doc;
        });
        when(documents.findByUploadedBy(user)).thenReturn(List.of());

        byte[] payload = "Sample document payload".getBytes(StandardCharsets.UTF_8);
        MockMultipartFile file = new MockMultipartFile("file", "invoice.pdf", "application/pdf", payload);
        DocumentRequest req = new DocumentRequest();
        req.setFileName("invoice.pdf");
        req.setFileType("PDF");
        req.setCategory("Invoices");
        req.setDepartment("Finance");

        DocumentServiceImpl service = new DocumentServiceImpl(
                documents, users, files, categories, departments, shares, notes, folders, versions, audit, quota);
        var savedDto = service.uploadDocument(file, req);

        verify(quota).reserve(user, payload.length);
        assertEquals((long) payload.length, savedDto.getFileSize());

        Document storedDoc = Document.builder()
                .id(42L)
                .fileName("invoice.pdf")
                .filePath("https://cdn.example.com/doc.pdf")
                .fileSize((long) payload.length)
                .uploadedBy(user)
                .uploadedAt(LocalDateTime.now())
                .deletedAt(LocalDateTime.now())
                .build();
        DocumentVersion currentVersion = DocumentVersion.builder()
                .document(storedDoc)
                .versionNumber(1)
                .filePath("https://cdn.example.com/doc.pdf")
                .fileSize((long) payload.length)
                .createdAt(LocalDateTime.now())
                .build();
        DocumentVersion oldVersion = DocumentVersion.builder()
                .document(storedDoc)
                .versionNumber(0)
                .filePath("https://cdn.example.com/old.pdf")
                .fileSize(999L)
                .createdAt(LocalDateTime.now().minusMonths(2))
                .build();

        when(documents.findByUploadedByAndId(user, 42L)).thenReturn(Optional.of(storedDoc));
        when(versions.findByDocumentOrderByVersionNumberDesc(storedDoc)).thenReturn(List.of(currentVersion, oldVersion));
        when(quota.isInCurrentPeriod(eq(user), eq(LocalDate.now()))).thenReturn(true);
        when(quota.isInCurrentPeriod(eq(user), eq(LocalDate.now().minusMonths(2)))).thenReturn(false);

        service.purge(42L);

        verify(quota).release(user, (long) payload.length);
        verify(files).deleteFile("https://cdn.example.com/doc.pdf");
    }

    @Test
    void copyCreatesIndependentDocumentInTargetFolder() {
        DocumentRepository documents = mock(DocumentRepository.class);
        UserRepository users = mock(UserRepository.class);
        FileStorageService files = mock(FileStorageService.class);
        CategoryRepository categories = mock(CategoryRepository.class);
        DepartmentRepository departments = mock(DepartmentRepository.class);
        DocumentShareRepository shares = mock(DocumentShareRepository.class);
        DocumentNoteRepository notes = mock(DocumentNoteRepository.class);
        FolderRepository folders = mock(FolderRepository.class);
        DocumentVersionRepository versions = mock(DocumentVersionRepository.class);
        AuditService audit = mock(AuditService.class);
        QuotaService quota = mock(QuotaService.class);

        User user = User.builder().id(1L).fullName("Test User").email("user@example.com").role(Role.ROLE_USER).build();
        Folder targetFolder = Folder.builder().id(9L).name("Finance").owner(user).build();
        Document source = Document.builder()
                .id(10L).fileName("report.pdf").filePath("https://cdn.example.com/report.pdf")
                .fileType("PDF").fileSize(2048L).category("Invoices").department("Finance")
                .documentCode("DOC-INVO-PDF-U001-12345678").uploadedBy(user).build();

        SecurityContextHolder.getContext().setAuthentication(new UsernamePasswordAuthenticationToken("user@example.com", "pw"));
        when(users.findByEmail("user@example.com")).thenReturn(Optional.of(user));
        when(documents.findById(10L)).thenReturn(Optional.of(source));
        when(folders.findByIdAndOwner(9L, user)).thenReturn(Optional.of(targetFolder));
        when(documents.saveAndFlush(any())).thenAnswer(inv -> {
            Document doc = inv.getArgument(0);
            doc.setId(11L);
            return doc;
        });
        when(documents.findByUploadedBy(user)).thenReturn(List.of(source));

        DocumentServiceImpl service = new DocumentServiceImpl(
                documents, users, files, categories, departments, shares, notes, folders, versions, audit, quota);
        var copied = service.copy(10L, 9L);

        assertEquals(11L, copied.getId());
        assertEquals(9L, copied.getFolderId());
        assertEquals("report.pdf", copied.getFileName());
        assertNotEquals(source.getDocumentCode(), copied.getDocumentCode());
        verify(audit).record(eq(user), any(), eq("COPY"), contains("Finance"));
    }
}
