# 02 — Data Model

Complete `schema.prisma`. ~55 models across 10 domains. Copy this into `apps/api/prisma/schema.prisma` and split into `.prisma` files with `prismaSchemaFolder` once it grows.

---

## Domain map

```
IDENTITY   Organisation Department User Role Permission RolePermission Session
           RefreshToken PasswordResetToken EmailVerificationToken Invitation AuditLog
PROJECT    Project ProjectMember Phase Milestone ProjectSetting
WORK       Task TaskDependency TaskAssignee Subtask TimeLog Attendance DailyReport Crew CrewMember
PROCURE    Vendor VendorContact MaterialCategory Material SpecialItem
           MaterialRequest MaterialRequestItem Approval Rfq RfqVendor
           Quotation QuotationItem PurchaseOrder PurchaseOrderItem
           GoodsReceipt GoodsReceiptItem InventoryItem InventoryMovement
FINANCE    Budget BudgetLine CostEntry VariationOrder Invoice InvoiceItem Payment
QUALITY    Inspection InspectionItem Snag SafetyIncident
ASSET      Equipment EquipmentAllocation
CONTENT    FileObject Document DocumentVersion Comment Mention
PLATFORM   Notification NotificationPreference ActivityLog SystemSetting
```

---

## 1. Generator, datasource, shared conventions

```prisma
generator client {
  provider        = "prisma-client-js"
  previewFeatures = ["fullTextSearchPostgres", "relationJoins"]
}

datasource db {
  provider = "postgresql"
  url      = env("DATABASE_URL")
}
```

Every model follows this shape (shown fully once, abbreviated afterwards):

```prisma
id          String    @id @default(uuid()) @db.Uuid
createdAt   DateTime  @default(now())
updatedAt   DateTime  @updatedAt
deletedAt   DateTime?                       // soft delete
createdById String?   @db.Uuid
updatedById String?   @db.Uuid
```

Money: `Decimal @db.Decimal(18,2)` + a `currency String @db.Char(3)`.
Percentages: `Decimal @db.Decimal(5,2)` (0.00–100.00).
Quantities: `Decimal @db.Decimal(18,4)`.

---

## 2. Enums

```prisma
enum UserStatus          { PENDING_INVITE ACTIVE SUSPENDED DEACTIVATED }
enum ProjectStatus       { DRAFT PLANNING IN_PROGRESS ON_HOLD COMPLETED CANCELLED CLOSED }
enum ProjectPriority     { LOW MEDIUM HIGH CRITICAL }
enum ProjectRole         { MANAGER ENGINEER SUPERVISOR LABOUR VIEWER CLIENT }
enum PhaseStatus         { NOT_STARTED IN_PROGRESS ON_HOLD COMPLETED }
enum MilestoneStatus     { PENDING ACHIEVED MISSED }
enum TaskStatus          { BACKLOG PENDING IN_PROGRESS BLOCKED IN_REVIEW COMPLETED CANCELLED }
enum TaskPriority        { LOW MEDIUM HIGH URGENT }
enum DependencyType      { FINISH_TO_START START_TO_START FINISH_TO_FINISH START_TO_FINISH }
enum AttendanceStatus    { PRESENT ABSENT HALF_DAY LEAVE HOLIDAY }
enum VendorStatus        { ACTIVE INACTIVE BLACKLISTED PENDING_APPROVAL }
enum MaterialUnit        { PCS KG TON M M2 M3 LITRE BAG ROLL BUNDLE LUMP_SUM HOUR DAY }
enum RequestStatus       { DRAFT SUBMITTED PENDING_APPROVAL APPROVED REJECTED RFQ_ISSUED
                           QUOTED ORDERED PARTIALLY_DELIVERED DELIVERED CANCELLED }
enum ApprovalStatus      { PENDING APPROVED REJECTED SKIPPED }
enum RfqStatus           { DRAFT SENT CLOSED AWARDED CANCELLED }
enum QuotationStatus     { DRAFT SUBMITTED UNDER_REVIEW SHORTLISTED AWARDED REJECTED EXPIRED }
enum PurchaseOrderStatus { DRAFT ISSUED ACKNOWLEDGED PARTIALLY_RECEIVED RECEIVED CANCELLED CLOSED }
enum ReceiptStatus       { DRAFT ACCEPTED PARTIALLY_ACCEPTED REJECTED }
enum MovementType        { IN OUT ADJUSTMENT TRANSFER WASTAGE RETURN }
enum InvoiceStatus       { DRAFT SENT PARTIALLY_PAID PAID OVERDUE VOID }
enum PaymentMethod       { BANK_TRANSFER CHEQUE CASH CARD ONLINE }
enum VariationStatus     { DRAFT SUBMITTED APPROVED REJECTED }
enum InspectionResult    { PASS FAIL CONDITIONAL_PASS NOT_APPLICABLE }
enum SnagSeverity        { MINOR MAJOR CRITICAL }
enum SnagStatus          { OPEN IN_PROGRESS RESOLVED VERIFIED REOPENED CLOSED }
enum IncidentSeverity    { NEAR_MISS MINOR MAJOR FATAL }
enum EquipmentStatus     { AVAILABLE ALLOCATED MAINTENANCE RETIRED }
enum FileStatus          { PENDING READY FAILED QUARANTINED }
enum FilePurpose         { AVATAR PROJECT_COVER PROGRESS_PHOTO MATERIAL_IMAGE DOCUMENT
                           QUOTATION_ATTACHMENT RECEIPT_PROOF INSPECTION_PHOTO SNAG_PHOTO INCIDENT_PHOTO }
enum NotificationChannel { IN_APP EMAIL PUSH SMS }
enum NotificationType    { TASK_ASSIGNED TASK_DUE_SOON TASK_OVERDUE TASK_COMPLETED
                           PROJECT_ASSIGNED PROJECT_STATUS_CHANGED PHASE_COMPLETED MILESTONE_DUE
                           MATERIAL_REQUEST_SUBMITTED MATERIAL_REQUEST_APPROVED MATERIAL_REQUEST_REJECTED
                           QUOTATION_RECEIVED QUOTATION_AWARDED PO_ISSUED GOODS_RECEIVED
                           INVOICE_DUE PAYMENT_RECORDED SNAG_ASSIGNED INCIDENT_REPORTED
                           MENTION COMMENT_REPLY DAILY_DIGEST SYSTEM_ANNOUNCEMENT }
enum AuditAction         { CREATE UPDATE DELETE RESTORE LOGIN LOGOUT LOGIN_FAILED
                           PASSWORD_CHANGED PERMISSION_CHANGED STATUS_CHANGED EXPORT IMPERSONATE }
```

---

## 3. Identity

```prisma
model Organisation {
  id            String  @id @default(uuid()) @db.Uuid
  name          String
  legalName     String?
  registrationNo String?
  taxId         String?
  email         String?
  phone         String?
  addressLine1  String?
  addressLine2  String?
  city          String?
  country       String?
  logoFileId    String? @db.Uuid
  timezone      String  @default("Asia/Colombo")
  currency      String  @default("LKR") @db.Char(3)
  dateFormat    String  @default("dd MMM yyyy")
  fiscalYearStart Int   @default(1)          // month 1-12

  users       User[]
  projects    Project[]
  vendors     Vendor[]
  departments Department[]
  settings    SystemSetting[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
}

model Department {
  id     String @id @default(uuid()) @db.Uuid
  orgId  String @db.Uuid
  name   String
  code   String?
  headId String? @db.Uuid

  organisation Organisation @relation(fields: [orgId], references: [id])
  head         User?        @relation("DeptHead", fields: [headId], references: [id])
  members      User[]       @relation("DeptMembers")

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@unique([orgId, name])
}

model User {
  id                String     @id @default(uuid()) @db.Uuid
  orgId             String     @db.Uuid
  employeeCode      String?                                  // e.g. BC-0042
  firstName         String
  lastName          String
  email             String
  emailVerifiedAt   DateTime?
  phone             String?
  passwordHash      String?                                  // null until invite accepted
  avatarFileId      String?    @db.Uuid
  roleId            String     @db.Uuid
  departmentId      String?    @db.Uuid
  designation       String?                                  // "Senior Site Engineer"
  status            UserStatus @default(PENDING_INVITE)
  mustChangePassword Boolean   @default(false)
  mfaEnabled        Boolean    @default(false)
  mfaSecret         String?
  mfaBackupCodes    String[]   @default([])
  locale            String     @default("en")
  timezone          String?
  lastLoginAt       DateTime?
  lastLoginIp       String?
  failedLoginCount  Int        @default(0)
  lockedUntil       DateTime?
  // labour-specific
  dailyWageRate     Decimal?   @db.Decimal(18,2)
  skillTags         String[]   @default([])
  joinedAt          DateTime   @default(now())

  organisation      Organisation @relation(fields: [orgId], references: [id])
  role              Role         @relation(fields: [roleId], references: [id])
  department        Department?  @relation("DeptMembers", fields: [departmentId], references: [id])
  headedDepartments Department[] @relation("DeptHead")

  sessions           Session[]
  refreshTokens      RefreshToken[]
  projectMemberships ProjectMember[]
  managedProjects    Project[]        @relation("ProjectManager")
  taskAssignments    TaskAssignee[]
  createdTasks       Task[]           @relation("TaskCreator")
  timeLogs           TimeLog[]
  attendances        Attendance[]     @relation("AttendanceUser")
  dailyReports       DailyReport[]
  materialRequests   MaterialRequest[]
  approvals          Approval[]
  comments           Comment[]
  mentions           Mention[]
  notifications      Notification[]
  notificationPrefs  NotificationPreference[]
  auditLogs          AuditLog[]
  invitationsSent    Invitation[]     @relation("InvitedBy")
  snagsAssigned      Snag[]           @relation("SnagAssignee")

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?

  @@unique([orgId, email])
  @@index([orgId, status])
  @@index([roleId])
  @@index([email])
}

model Role {
  id          String  @id @default(uuid()) @db.Uuid
  orgId       String? @db.Uuid                      // null = system role
  key         String                                 // SUPER_ADMIN, PROJECT_MANAGER…
  name        String
  description String?
  isSystem    Boolean @default(false)                // cannot be deleted or edited
  isGlobal    Boolean @default(false)                // bypasses project-scope check
  level       Int     @default(50)                   // hierarchy: 100 super, 90 admin, 70 pm…
  colorHex    String?                                // chip colour in UI

  permissions RolePermission[]
  users       User[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@unique([orgId, key])
}

model Permission {
  id          String @id @default(uuid()) @db.Uuid
  key         String @unique                         // "material_request:approve"
  resource    String                                 // "material_request"
  action      String                                 // "approve"
  description String
  group       String                                 // "Procurement" — for the UI matrix
  roles       RolePermission[]
}

model RolePermission {
  roleId       String @db.Uuid
  permissionId String @db.Uuid
  role         Role       @relation(fields: [roleId], references: [id], onDelete: Cascade)
  permission   Permission @relation(fields: [permissionId], references: [id], onDelete: Cascade)
  @@id([roleId, permissionId])
}

model Session {
  id           String   @id @default(uuid()) @db.Uuid
  userId       String   @db.Uuid
  deviceLabel  String?                                // "Chrome on macOS"
  userAgent    String?
  ipAddress    String?
  lastSeenAt   DateTime @default(now())
  revokedAt    DateTime?
  expiresAt    DateTime
  user         User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  refreshTokens RefreshToken[]
  createdAt DateTime @default(now())
  @@index([userId, revokedAt])
}

model RefreshToken {
  id             String   @id @default(uuid()) @db.Uuid
  sessionId      String   @db.Uuid
  userId         String   @db.Uuid
  tokenHash      String   @unique                     // sha256 of the raw token
  family         String   @db.Uuid                    // rotation family for reuse detection
  expiresAt      DateTime
  usedAt         DateTime?
  revokedAt      DateTime?
  replacedById   String?  @db.Uuid
  session Session @relation(fields: [sessionId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId],   references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  @@index([userId])
  @@index([family])
}

model PasswordResetToken {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @db.Uuid
  tokenHash String   @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime @default(now())
  @@index([userId])
}

model EmailVerificationToken {
  id        String   @id @default(uuid()) @db.Uuid
  userId    String   @db.Uuid
  email     String
  tokenHash String   @unique
  expiresAt DateTime
  usedAt    DateTime?
  createdAt DateTime @default(now())
}

model Invitation {
  id           String     @id @default(uuid()) @db.Uuid
  orgId        String     @db.Uuid
  email        String
  roleId       String     @db.Uuid
  departmentId String?    @db.Uuid
  projectIds   String[]   @default([])                // auto-assign on accept
  invitedById  String     @db.Uuid
  tokenHash    String     @unique
  expiresAt    DateTime
  acceptedAt   DateTime?
  revokedAt    DateTime?
  invitedBy    User @relation("InvitedBy", fields: [invitedById], references: [id])
  createdAt DateTime @default(now())
  @@index([orgId, email])
}

model AuditLog {
  id          String      @id @default(uuid()) @db.Uuid
  orgId       String      @db.Uuid
  userId      String?     @db.Uuid
  action      AuditAction
  entityType  String                                   // "Project"
  entityId    String?     @db.Uuid
  summary     String                                   // human sentence for the feed
  before      Json?
  after       Json?
  diff        Json?                                    // changed keys only
  ipAddress   String?
  userAgent   String?
  createdAt   DateTime    @default(now())
  user User? @relation(fields: [userId], references: [id])
  @@index([orgId, createdAt])
  @@index([entityType, entityId])
  @@index([userId, createdAt])
}
```

---

## 4. Project

```prisma
model Project {
  id             String          @id @default(uuid()) @db.Uuid
  orgId          String          @db.Uuid
  code           String                                  // "PRJ-2026-001", generated
  name           String
  description    String?
  status         ProjectStatus   @default(PLANNING)
  priority       ProjectPriority @default(MEDIUM)
  projectType    String?                                 // Residential / Commercial / Infra
  location       String?
  addressLine1   String?
  city           String?
  latitude       Decimal?        @db.Decimal(10,7)
  longitude      Decimal?        @db.Decimal(10,7)
  startDate      DateTime
  endDate        DateTime?
  actualEndDate  DateTime?
  budget         Decimal         @db.Decimal(18,2) @default(0)
  contractValue  Decimal?        @db.Decimal(18,2)
  currency       String          @default("LKR") @db.Char(3)
  progressPct    Decimal         @db.Decimal(5,2) @default(0)   // COMPUTED, not user-entered
  healthScore    Int?                                            // 0-100, derived nightly
  coverFileId    String?         @db.Uuid
  managerId      String?         @db.Uuid
  clientName     String?
  clientContact  String?
  clientEmail    String?
  clientUserId   String?         @db.Uuid                        // portal access
  tags           String[]        @default([])
  isArchived     Boolean         @default(false)

  organisation Organisation @relation(fields: [orgId], references: [id])
  manager      User?        @relation("ProjectManager", fields: [managerId], references: [id])
  members      ProjectMember[]
  phases       Phase[]
  milestones   Milestone[]
  tasks        Task[]
  materialRequests MaterialRequest[]
  specialItems SpecialItem[]
  rfqs         Rfq[]
  purchaseOrders PurchaseOrder[]
  budgets      Budget[]
  costEntries  CostEntry[]
  variations   VariationOrder[]
  invoices     Invoice[]
  inspections  Inspection[]
  snags        Snag[]
  incidents    SafetyIncident[]
  documents    Document[]
  dailyReports DailyReport[]
  attendances  Attendance[]
  equipment    EquipmentAllocation[]
  inventory    InventoryItem[]
  comments     Comment[]
  files        FileObject[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  createdById String? @db.Uuid

  @@unique([orgId, code])
  @@index([orgId, status])
  @@index([managerId])
  @@index([orgId, deletedAt])
}

model ProjectMember {
  id          String      @id @default(uuid()) @db.Uuid
  projectId   String      @db.Uuid
  userId      String      @db.Uuid
  projectRole ProjectRole @default(ENGINEER)
  allocationPct Int       @default(100)
  joinedAt    DateTime    @default(now())
  leftAt      DateTime?
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [userId],    references: [id], onDelete: Cascade)
  @@unique([projectId, userId])
  @@index([userId])
}

model Phase {
  id            String      @id @default(uuid()) @db.Uuid
  projectId     String      @db.Uuid
  name          String
  description   String?
  sequence      Int
  status        PhaseStatus @default(NOT_STARTED)
  startDate     DateTime?
  endDate       DateTime?
  actualStartDate DateTime?
  actualEndDate DateTime?
  estimatedCost Decimal     @db.Decimal(18,2) @default(0)
  actualCost    Decimal     @db.Decimal(18,2) @default(0)
  weight        Decimal     @db.Decimal(5,2)  @default(0)   // % contribution to project progress
  progressPct   Decimal     @db.Decimal(5,2)  @default(0)   // computed from tasks
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  tasks   Task[]
  boqLines BudgetLine[]
  materialRequests MaterialRequest[]
  inspections Inspection[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@unique([projectId, sequence])
  @@index([projectId, status])
}

model Milestone {
  id          String          @id @default(uuid()) @db.Uuid
  projectId   String          @db.Uuid
  phaseId     String?         @db.Uuid
  name        String
  description String?
  dueDate     DateTime
  achievedAt  DateTime?
  status      MilestoneStatus @default(PENDING)
  isBillable  Boolean         @default(false)
  billingAmount Decimal?      @db.Decimal(18,2)
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@index([projectId, dueDate])
}
```

---

## 5. Work

```prisma
model Task {
  id           String       @id @default(uuid()) @db.Uuid
  projectId    String       @db.Uuid
  phaseId      String?      @db.Uuid
  parentTaskId String?      @db.Uuid
  code         String                                    // TSK-00123
  title        String
  description  String?
  status       TaskStatus   @default(PENDING)
  priority     TaskPriority @default(MEDIUM)
  progressPct  Decimal      @db.Decimal(5,2) @default(0)
  weight       Decimal      @db.Decimal(5,2) @default(1)
  startDate    DateTime?
  dueDate      DateTime?
  completedAt  DateTime?
  estimatedHours Decimal?   @db.Decimal(8,2)
  actualHours    Decimal?   @db.Decimal(8,2)
  location     String?                                    // "Level 4, Grid C-7"
  createdById  String       @db.Uuid
  blockedReason String?

  project    Project  @relation(fields: [projectId], references: [id], onDelete: Cascade)
  phase      Phase?   @relation(fields: [phaseId],   references: [id])
  parentTask Task?    @relation("SubTasks", fields: [parentTaskId], references: [id])
  subtasks   Task[]   @relation("SubTasks")
  creator    User     @relation("TaskCreator", fields: [createdById], references: [id])
  assignees  TaskAssignee[]
  dependsOn  TaskDependency[] @relation("Dependent")
  blocks     TaskDependency[] @relation("Predecessor")
  timeLogs   TimeLog[]
  comments   Comment[]
  files      FileObject[]
  materialRequests MaterialRequest[]
  checklistItems Json?                                    // [{label, done, doneAt, doneBy}]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@unique([projectId, code])
  @@index([projectId, status])
  @@index([phaseId])
  @@index([dueDate, status])
}

model TaskAssignee {
  taskId     String   @db.Uuid
  userId     String   @db.Uuid
  assignedAt DateTime @default(now())
  isPrimary  Boolean  @default(false)
  task Task @relation(fields: [taskId], references: [id], onDelete: Cascade)
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@id([taskId, userId])
  @@index([userId])
}

model TaskDependency {
  id            String         @id @default(uuid()) @db.Uuid
  taskId        String         @db.Uuid                   // the dependent
  dependsOnId   String         @db.Uuid                   // the predecessor
  type          DependencyType @default(FINISH_TO_START)
  lagDays       Int            @default(0)
  task      Task @relation("Dependent",   fields: [taskId],      references: [id], onDelete: Cascade)
  dependsOn Task @relation("Predecessor", fields: [dependsOnId], references: [id], onDelete: Cascade)
  @@unique([taskId, dependsOnId])
}

model TimeLog {
  id        String    @id @default(uuid()) @db.Uuid
  taskId    String?   @db.Uuid
  projectId String    @db.Uuid
  userId    String    @db.Uuid
  date      DateTime  @db.Date
  startedAt DateTime?
  endedAt   DateTime?
  hours     Decimal   @db.Decimal(6,2)
  notes     String?
  isApproved Boolean  @default(false)
  approvedById String? @db.Uuid
  task Task? @relation(fields: [taskId], references: [id])
  user User  @relation(fields: [userId], references: [id])
  createdAt DateTime @default(now())
  @@index([userId, date])
  @@index([projectId, date])
}

model Attendance {
  id         String           @id @default(uuid()) @db.Uuid
  projectId  String           @db.Uuid
  userId     String           @db.Uuid
  date       DateTime         @db.Date
  status     AttendanceStatus @default(PRESENT)
  checkInAt  DateTime?
  checkOutAt DateTime?
  checkInLat Decimal?         @db.Decimal(10,7)
  checkInLng Decimal?         @db.Decimal(10,7)
  overtimeHours Decimal?      @db.Decimal(5,2)
  markedById String?          @db.Uuid
  notes      String?
  project Project @relation(fields: [projectId], references: [id])
  user    User    @relation("AttendanceUser", fields: [userId], references: [id])
  @@unique([projectId, userId, date])
  @@index([date])
}

model DailyReport {
  id             String   @id @default(uuid()) @db.Uuid
  projectId      String   @db.Uuid
  reportedById   String   @db.Uuid
  date           DateTime @db.Date
  weather        String?
  temperatureC   Int?
  manpowerCount  Int      @default(0)
  workDone       String
  issues         String?
  nextDayPlan    String?
  equipmentUsed  Json?                                    // [{equipmentId, hours}]
  materialsUsed  Json?                                    // [{materialId, qty, unit}]
  visitorLog     String?
  submittedAt    DateTime?
  project  Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  reporter User    @relation(fields: [reportedById], references: [id])
  files    FileObject[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([projectId, date, reportedById])
  @@index([projectId, date])
}
```

---

## 6. Procurement

```prisma
model Vendor {
  id             String       @id @default(uuid()) @db.Uuid
  orgId          String       @db.Uuid
  code           String                                   // VEN-0007
  companyName    String
  contactPerson  String?
  email          String?
  phone          String?
  altPhone       String?
  website        String?
  addressLine1   String?
  city           String?
  country        String?
  taxId          String?
  categories     String[]     @default([])                // ["STEEL_METAL","CONCRETE"]
  status         VendorStatus @default(ACTIVE)
  rating         Decimal?     @db.Decimal(3,2)            // 0.00 - 5.00, computed
  ratingCount    Int          @default(0)
  paymentTerms   String?                                  // "Net 30"
  creditLimit    Decimal?     @db.Decimal(18,2)
  bankDetails    Json?
  notes          String?
  logoFileId     String?      @db.Uuid
  onTimeDeliveryPct Decimal?  @db.Decimal(5,2)            // computed from GRNs

  organisation Organisation @relation(fields: [orgId], references: [id])
  contacts     VendorContact[]
  materials    Material[]
  quotations   Quotation[]
  purchaseOrders PurchaseOrder[]
  invoices     Invoice[]
  rfqInvites   RfqVendor[]
  documents    Document[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@unique([orgId, code])
  @@index([orgId, status])
}

model VendorContact {
  id       String @id @default(uuid()) @db.Uuid
  vendorId String @db.Uuid
  name     String
  role     String?
  email    String?
  phone    String?
  isPrimary Boolean @default(false)
  vendor Vendor @relation(fields: [vendorId], references: [id], onDelete: Cascade)
}

model MaterialCategory {
  id       String  @id @default(uuid()) @db.Uuid
  orgId    String  @db.Uuid
  name     String
  slug     String
  parentId String? @db.Uuid
  iconKey  String?
  parent   MaterialCategory?  @relation("CatTree", fields: [parentId], references: [id])
  children MaterialCategory[] @relation("CatTree")
  materials Material[]
  @@unique([orgId, slug])
}

model Material {
  id           String       @id @default(uuid()) @db.Uuid
  orgId        String       @db.Uuid
  vendorId     String?      @db.Uuid
  categoryId   String?      @db.Uuid
  sku          String?
  name         String
  description  String?
  specification String?                                  // grade, standard, dimensions
  brand        String?
  unit         MaterialUnit @default(PCS)
  unitPrice    Decimal      @db.Decimal(18,2) @default(0)
  currency     String       @default("LKR") @db.Char(3)
  taxRatePct   Decimal      @db.Decimal(5,2) @default(0)
  stockQty     Decimal      @db.Decimal(18,4) @default(0)   // central store
  reorderLevel Decimal?     @db.Decimal(18,4)
  leadTimeDays Int?
  imageFileId  String?      @db.Uuid
  isActive     Boolean      @default(true)
  vendor   Vendor?           @relation(fields: [vendorId],   references: [id])
  category MaterialCategory? @relation(fields: [categoryId], references: [id])
  requestItems MaterialRequestItem[]
  quotationItems QuotationItem[]
  poItems      PurchaseOrderItem[]
  inventory    InventoryItem[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@index([orgId, categoryId])
  @@index([vendorId])
}

/// A product needed for ONE project only — never in the shared catalog
/// unless an admin promotes it. e.g. "Custom Curtain Wall System – Atrium".
model SpecialItem {
  id            String       @id @default(uuid()) @db.Uuid
  projectId     String       @db.Uuid
  phaseId       String?      @db.Uuid
  name          String
  description   String
  specification String?
  unit          MaterialUnit @default(LUMP_SUM)
  quantity      Decimal      @db.Decimal(18,4)
  estimatedCost Decimal?     @db.Decimal(18,2)
  requiredByDate DateTime?
  justification String?                                   // why it can't be a catalog item
  isCustomFabrication Boolean @default(false)
  promotedMaterialId String?  @db.Uuid                    // set if admin promotes to catalog
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  files   FileObject[]                                    // spec sheets, drawings
  requestItems MaterialRequestItem[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@index([projectId])
}

model MaterialRequest {
  id            String        @id @default(uuid()) @db.Uuid
  orgId         String        @db.Uuid
  projectId     String        @db.Uuid
  phaseId       String?       @db.Uuid
  taskId        String?       @db.Uuid
  code          String                                    // MR-2026-0042
  title         String
  status        RequestStatus @default(DRAFT)
  priority      TaskPriority  @default(MEDIUM)
  requiredByDate DateTime?
  deliveryLocation String?
  justification String?
  requestedById String        @db.Uuid
  submittedAt   DateTime?
  approvedAt    DateTime?
  rejectedAt    DateTime?
  rejectionReason String?
  estimatedTotal Decimal      @db.Decimal(18,2) @default(0)
  currency      String        @default("LKR") @db.Char(3)

  project     Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  phase       Phase?  @relation(fields: [phaseId],   references: [id])
  task        Task?   @relation(fields: [taskId],    references: [id])
  requestedBy User    @relation(fields: [requestedById], references: [id])
  items       MaterialRequestItem[]
  approvals   Approval[]
  rfqs        Rfq[]
  files       FileObject[]
  comments    Comment[]

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@unique([orgId, code])
  @@index([projectId, status])
  @@index([status, createdAt])
}

model MaterialRequestItem {
  id            String       @id @default(uuid()) @db.Uuid
  requestId     String       @db.Uuid
  materialId    String?      @db.Uuid                    // catalog item …
  specialItemId String?      @db.Uuid                    // … or project-specific item
  descriptionOverride String?
  quantity      Decimal      @db.Decimal(18,4)
  unit          MaterialUnit
  estimatedUnitPrice Decimal @db.Decimal(18,2) @default(0)
  estimatedTotal     Decimal @db.Decimal(18,2) @default(0)
  approvedQuantity   Decimal? @db.Decimal(18,4)
  deliveredQuantity  Decimal  @db.Decimal(18,4) @default(0)
  notes         String?
  request     MaterialRequest @relation(fields: [requestId], references: [id], onDelete: Cascade)
  material    Material?       @relation(fields: [materialId], references: [id])
  specialItem SpecialItem?    @relation(fields: [specialItemId], references: [id])
  @@index([requestId])
}

/// Generic multi-step approval chain, reused by MaterialRequest,
/// VariationOrder, PurchaseOrder and Invoice.
model Approval {
  id          String         @id @default(uuid()) @db.Uuid
  entityType  String                                     // "MaterialRequest"
  entityId    String         @db.Uuid
  requestId   String?        @db.Uuid                    // FK convenience for material requests
  step        Int                                        // 1, 2, 3…
  approverId  String?        @db.Uuid                    // specific user…
  approverRoleId String?     @db.Uuid                    // …or anyone with this role
  status      ApprovalStatus @default(PENDING)
  decidedAt   DateTime?
  comment     String?
  thresholdAmount Decimal?   @db.Decimal(18,2)           // step applies above this value
  approver User?            @relation(fields: [approverId], references: [id])
  request  MaterialRequest? @relation(fields: [requestId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  @@index([entityType, entityId])
  @@index([approverId, status])
}

model Rfq {
  id          String    @id @default(uuid()) @db.Uuid
  orgId       String    @db.Uuid
  projectId   String    @db.Uuid
  requestId   String?   @db.Uuid
  code        String                                     // RFQ-2026-0018
  title       String
  scope       String?
  status      RfqStatus @default(DRAFT)
  issuedAt    DateTime?
  dueAt       DateTime?
  closedAt    DateTime?
  awardedQuotationId String? @db.Uuid
  terms       String?
  project Project          @relation(fields: [projectId], references: [id])
  request MaterialRequest? @relation(fields: [requestId], references: [id])
  vendors RfqVendor[]
  quotations Quotation[]
  files   FileObject[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([orgId, code])
  @@index([projectId, status])
}

model RfqVendor {
  rfqId     String    @db.Uuid
  vendorId  String    @db.Uuid
  invitedAt DateTime  @default(now())
  viewedAt  DateTime?
  respondedAt DateTime?
  declinedReason String?
  rfq    Rfq    @relation(fields: [rfqId],    references: [id], onDelete: Cascade)
  vendor Vendor @relation(fields: [vendorId], references: [id], onDelete: Cascade)
  @@id([rfqId, vendorId])
}

model Quotation {
  id            String          @id @default(uuid()) @db.Uuid
  orgId         String          @db.Uuid
  rfqId         String?         @db.Uuid
  projectId     String          @db.Uuid
  vendorId      String          @db.Uuid
  code          String                                    // QT-2026-0091
  title         String
  status        QuotationStatus @default(DRAFT)
  quotedAt      DateTime?
  validUntil    DateTime?
  deliveryDays  Int?
  subtotal      Decimal         @db.Decimal(18,2) @default(0)
  taxAmount     Decimal         @db.Decimal(18,2) @default(0)
  discountAmount Decimal        @db.Decimal(18,2) @default(0)
  totalAmount   Decimal         @db.Decimal(18,2) @default(0)
  currency      String          @default("LKR") @db.Char(3)
  paymentTerms  String?
  warrantyTerms String?
  notes         String?
  rejectionReason String?
  awardedAt     DateTime?
  awardedById   String?         @db.Uuid
  scoreTechnical Decimal?       @db.Decimal(5,2)          // manual evaluation score
  scoreCommercial Decimal?      @db.Decimal(5,2)
  rfq    Rfq?   @relation(fields: [rfqId], references: [id])
  vendor Vendor @relation(fields: [vendorId], references: [id])
  items  QuotationItem[]
  files  FileObject[]
  purchaseOrders PurchaseOrder[]
  comments Comment[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@unique([orgId, code])
  @@index([projectId, status])
  @@index([vendorId])
}

model QuotationItem {
  id          String       @id @default(uuid()) @db.Uuid
  quotationId String       @db.Uuid
  materialId  String?      @db.Uuid
  specialItemId String?    @db.Uuid
  description String
  quantity    Decimal      @db.Decimal(18,4)
  unit        MaterialUnit
  unitPrice   Decimal      @db.Decimal(18,2)
  taxRatePct  Decimal      @db.Decimal(5,2) @default(0)
  lineTotal   Decimal      @db.Decimal(18,2)
  leadTimeDays Int?
  remarks     String?
  quotation Quotation @relation(fields: [quotationId], references: [id], onDelete: Cascade)
  material  Material? @relation(fields: [materialId],  references: [id])
  @@index([quotationId])
}

model PurchaseOrder {
  id           String              @id @default(uuid()) @db.Uuid
  orgId        String              @db.Uuid
  projectId    String              @db.Uuid
  vendorId     String              @db.Uuid
  quotationId  String?             @db.Uuid
  code         String                                     // PO-2026-0033
  status       PurchaseOrderStatus @default(DRAFT)
  issuedAt     DateTime?
  expectedDeliveryDate DateTime?
  deliveryAddress String?
  subtotal     Decimal             @db.Decimal(18,2) @default(0)
  taxAmount    Decimal             @db.Decimal(18,2) @default(0)
  totalAmount  Decimal             @db.Decimal(18,2) @default(0)
  currency     String              @default("LKR") @db.Char(3)
  paymentTerms String?
  notes        String?
  issuedById   String?             @db.Uuid
  project   Project    @relation(fields: [projectId],  references: [id])
  vendor    Vendor     @relation(fields: [vendorId],   references: [id])
  quotation Quotation? @relation(fields: [quotationId],references: [id])
  items     PurchaseOrderItem[]
  receipts  GoodsReceipt[]
  invoices  Invoice[]
  files     FileObject[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([orgId, code])
  @@index([projectId, status])
}

model PurchaseOrderItem {
  id          String       @id @default(uuid()) @db.Uuid
  poId        String       @db.Uuid
  materialId  String?      @db.Uuid
  description String
  quantity    Decimal      @db.Decimal(18,4)
  unit        MaterialUnit
  unitPrice   Decimal      @db.Decimal(18,2)
  taxRatePct  Decimal      @db.Decimal(5,2) @default(0)
  lineTotal   Decimal      @db.Decimal(18,2)
  receivedQty Decimal      @db.Decimal(18,4) @default(0)
  po       PurchaseOrder @relation(fields: [poId], references: [id], onDelete: Cascade)
  material Material?     @relation(fields: [materialId], references: [id])
  receiptItems GoodsReceiptItem[]
}

model GoodsReceipt {
  id          String        @id @default(uuid()) @db.Uuid
  poId        String        @db.Uuid
  projectId   String        @db.Uuid
  code        String                                      // GRN-2026-0064
  status      ReceiptStatus @default(DRAFT)
  receivedAt  DateTime
  receivedById String       @db.Uuid
  deliveryNoteNo String?
  vehicleNo   String?
  remarks     String?
  po    PurchaseOrder @relation(fields: [poId], references: [id])
  items GoodsReceiptItem[]
  files FileObject[]                                      // delivery-note photo, material photos
  createdAt DateTime @default(now())
  @@index([poId])
}

model GoodsReceiptItem {
  id           String  @id @default(uuid()) @db.Uuid
  receiptId    String  @db.Uuid
  poItemId     String  @db.Uuid
  receivedQty  Decimal @db.Decimal(18,4)
  acceptedQty  Decimal @db.Decimal(18,4)
  rejectedQty  Decimal @db.Decimal(18,4) @default(0)
  rejectionReason String?
  receipt GoodsReceipt      @relation(fields: [receiptId], references: [id], onDelete: Cascade)
  poItem  PurchaseOrderItem @relation(fields: [poItemId],  references: [id])
}

model InventoryItem {
  id         String  @id @default(uuid()) @db.Uuid
  projectId  String  @db.Uuid
  materialId String  @db.Uuid
  quantity   Decimal @db.Decimal(18,4) @default(0)
  reservedQty Decimal @db.Decimal(18,4) @default(0)
  storeLocation String?
  project  Project  @relation(fields: [projectId],  references: [id])
  material Material @relation(fields: [materialId], references: [id])
  movements InventoryMovement[]
  @@unique([projectId, materialId, storeLocation])
}

model InventoryMovement {
  id            String       @id @default(uuid()) @db.Uuid
  inventoryItemId String     @db.Uuid
  type          MovementType
  quantity      Decimal      @db.Decimal(18,4)
  balanceAfter  Decimal      @db.Decimal(18,4)
  referenceType String?                                   // "GoodsReceipt" | "Task"
  referenceId   String?      @db.Uuid
  notes         String?
  performedById String       @db.Uuid
  inventoryItem InventoryItem @relation(fields: [inventoryItemId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  @@index([inventoryItemId, createdAt])
}
```

---

## 7. Finance

```prisma
model Budget {
  id        String  @id @default(uuid()) @db.Uuid
  projectId String  @db.Uuid
  name      String                                        // "Original", "Revision 2"
  version   Int     @default(1)
  isActive  Boolean @default(true)
  totalAmount Decimal @db.Decimal(18,2) @default(0)
  approvedAt DateTime?
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  lines   BudgetLine[]
  createdAt DateTime @default(now())
  @@unique([projectId, version])
}

/// Doubles as the BOQ line when linked to a phase.
model BudgetLine {
  id         String       @id @default(uuid()) @db.Uuid
  budgetId   String       @db.Uuid
  phaseId    String?      @db.Uuid
  itemCode   String?
  description String
  category   String?                                      // Material / Labour / Equipment / Subcontract
  quantity   Decimal      @db.Decimal(18,4) @default(1)
  unit       MaterialUnit @default(LUMP_SUM)
  rate       Decimal      @db.Decimal(18,2) @default(0)
  amount     Decimal      @db.Decimal(18,2) @default(0)
  budget Budget @relation(fields: [budgetId], references: [id], onDelete: Cascade)
  phase  Phase? @relation(fields: [phaseId],  references: [id])
  @@index([budgetId])
}

model CostEntry {
  id          String   @id @default(uuid()) @db.Uuid
  projectId   String   @db.Uuid
  phaseId     String?  @db.Uuid
  budgetLineId String? @db.Uuid
  category    String                                      // Material / Labour / Equipment / Overhead
  description String
  amount      Decimal  @db.Decimal(18,2)
  currency    String   @default("LKR") @db.Char(3)
  incurredOn  DateTime @db.Date
  sourceType  String?                                     // "PurchaseOrder" | "TimeLog" | "Manual"
  sourceId    String?  @db.Uuid
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  @@index([projectId, incurredOn])
}

model VariationOrder {
  id          String          @id @default(uuid()) @db.Uuid
  projectId   String          @db.Uuid
  code        String
  title       String
  description String
  reason      String?
  status      VariationStatus @default(DRAFT)
  costImpact  Decimal         @db.Decimal(18,2) @default(0)
  timeImpactDays Int          @default(0)
  submittedAt DateTime?
  approvedAt  DateTime?
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  files   FileObject[]
  createdAt DateTime @default(now())
  @@unique([projectId, code])
}

model Invoice {
  id          String        @id @default(uuid()) @db.Uuid
  orgId       String        @db.Uuid
  projectId   String        @db.Uuid
  vendorId    String?       @db.Uuid                      // payable
  clientName  String?                                     // receivable
  poId        String?       @db.Uuid
  code        String
  direction   String        @default("PAYABLE")           // PAYABLE | RECEIVABLE
  status      InvoiceStatus @default(DRAFT)
  issueDate   DateTime      @db.Date
  dueDate     DateTime      @db.Date
  subtotal    Decimal       @db.Decimal(18,2) @default(0)
  taxAmount   Decimal       @db.Decimal(18,2) @default(0)
  totalAmount Decimal       @db.Decimal(18,2) @default(0)
  paidAmount  Decimal       @db.Decimal(18,2) @default(0)
  currency    String        @default("LKR") @db.Char(3)
  notes       String?
  project Project        @relation(fields: [projectId], references: [id])
  vendor  Vendor?        @relation(fields: [vendorId],  references: [id])
  po      PurchaseOrder? @relation(fields: [poId],      references: [id])
  items    InvoiceItem[]
  payments Payment[]
  files    FileObject[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@unique([orgId, code])
  @@index([projectId, status])
  @@index([dueDate, status])
}

model InvoiceItem {
  id        String  @id @default(uuid()) @db.Uuid
  invoiceId String  @db.Uuid
  description String
  quantity  Decimal @db.Decimal(18,4) @default(1)
  unitPrice Decimal @db.Decimal(18,2)
  taxRatePct Decimal @db.Decimal(5,2) @default(0)
  lineTotal Decimal @db.Decimal(18,2)
  invoice Invoice @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
}

model Payment {
  id         String        @id @default(uuid()) @db.Uuid
  invoiceId  String        @db.Uuid
  amount     Decimal       @db.Decimal(18,2)
  currency   String        @default("LKR") @db.Char(3)
  method     PaymentMethod @default(BANK_TRANSFER)
  referenceNo String?
  paidOn     DateTime      @db.Date
  recordedById String      @db.Uuid
  notes      String?
  invoice Invoice @relation(fields: [invoiceId], references: [id], onDelete: Cascade)
  files   FileObject[]
  createdAt DateTime @default(now())
}
```

---

## 8. Quality, assets, content, platform

```prisma
model Inspection {
  id          String            @id @default(uuid()) @db.Uuid
  projectId   String            @db.Uuid
  phaseId     String?           @db.Uuid
  taskId      String?           @db.Uuid
  code        String
  title       String
  type        String                                      // "Concrete Pour" | "Rebar" | "Safety Walk"
  scheduledAt DateTime?
  inspectedAt DateTime?
  inspectorId String?           @db.Uuid
  result      InspectionResult?
  remarks     String?
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  items   InspectionItem[]
  files   FileObject[]
  snags   Snag[]
  createdAt DateTime @default(now())
  @@index([projectId, result])
}

model InspectionItem {
  id           String  @id @default(uuid()) @db.Uuid
  inspectionId String  @db.Uuid
  sequence     Int
  label        String
  isChecked    Boolean @default(false)
  result       InspectionResult?
  remarks      String?
  inspection Inspection @relation(fields: [inspectionId], references: [id], onDelete: Cascade)
}

model Snag {
  id           String       @id @default(uuid()) @db.Uuid
  projectId    String       @db.Uuid
  inspectionId String?      @db.Uuid
  code         String
  title        String
  description  String?
  location     String?
  severity     SnagSeverity @default(MINOR)
  status       SnagStatus   @default(OPEN)
  assignedToId String?      @db.Uuid
  dueDate      DateTime?
  resolvedAt   DateTime?
  verifiedAt   DateTime?
  project    Project     @relation(fields: [projectId], references: [id], onDelete: Cascade)
  inspection Inspection? @relation(fields: [inspectionId], references: [id])
  assignedTo User?       @relation("SnagAssignee", fields: [assignedToId], references: [id])
  files      FileObject[]
  comments   Comment[]
  createdAt DateTime @default(now())
  @@index([projectId, status])
}

model SafetyIncident {
  id          String           @id @default(uuid()) @db.Uuid
  projectId   String           @db.Uuid
  code        String
  occurredAt  DateTime
  location    String?
  severity    IncidentSeverity
  description String
  personsInvolved Json?                                   // [{name, userId?, injuryType}]
  immediateAction String?
  rootCause   String?
  correctiveAction String?
  reportedById String          @db.Uuid
  closedAt    DateTime?
  project Project @relation(fields: [projectId], references: [id], onDelete: Cascade)
  files   FileObject[]
  createdAt DateTime @default(now())
  @@index([projectId, occurredAt])
}

model Equipment {
  id           String          @id @default(uuid()) @db.Uuid
  orgId        String          @db.Uuid
  code         String
  name         String
  type         String
  serialNo     String?
  status       EquipmentStatus @default(AVAILABLE)
  purchaseDate DateTime?
  purchaseCost Decimal?        @db.Decimal(18,2)
  hourlyRate   Decimal?        @db.Decimal(18,2)
  nextServiceDate DateTime?
  imageFileId  String?         @db.Uuid
  allocations EquipmentAllocation[]
  @@unique([orgId, code])
}

model EquipmentAllocation {
  id          String   @id @default(uuid()) @db.Uuid
  equipmentId String   @db.Uuid
  projectId   String   @db.Uuid
  allocatedFrom DateTime
  allocatedTo   DateTime?
  returnedAt  DateTime?
  hoursUsed   Decimal? @db.Decimal(10,2)
  notes       String?
  equipment Equipment @relation(fields: [equipmentId], references: [id])
  project   Project   @relation(fields: [projectId],   references: [id])
  @@index([projectId])
}

model FileObject {
  id           String      @id @default(uuid()) @db.Uuid
  orgId        String      @db.Uuid
  purpose      FilePurpose
  status       FileStatus  @default(PENDING)
  originalName String
  storageKey   String      @unique                        // s3 object key
  mimeType     String
  sizeBytes    Int
  width        Int?
  height       Int?
  blurhash     String?
  variants     Json?                                      // {thumb:key, md:key, lg:key}
  checksum     String?
  metadata     Json?                                      // {geo:{lat,lng}, capturedAt}
  uploadedById String      @db.Uuid
  // polymorphic owners (nullable FKs keep referential integrity where it matters)
  projectId     String? @db.Uuid
  taskId        String? @db.Uuid
  requestId     String? @db.Uuid
  quotationId   String? @db.Uuid
  poId          String? @db.Uuid
  receiptId     String? @db.Uuid
  dailyReportId String? @db.Uuid
  inspectionId  String? @db.Uuid
  snagId        String? @db.Uuid
  incidentId    String? @db.Uuid
  specialItemId String? @db.Uuid
  documentVersionId String? @db.Uuid
  invoiceId     String? @db.Uuid
  paymentId     String? @db.Uuid
  variationId   String? @db.Uuid
  rfqId         String? @db.Uuid

  project Project? @relation(fields: [projectId], references: [id], onDelete: Cascade)
  task    Task?    @relation(fields: [taskId],    references: [id], onDelete: Cascade)
  // …remaining relations analogous

  caption   String?
  takenAt   DateTime?
  createdAt DateTime @default(now())
  deletedAt DateTime?
  @@index([projectId, purpose])
  @@index([orgId, createdAt])
}

model Document {
  id         String  @id @default(uuid()) @db.Uuid
  orgId      String  @db.Uuid
  projectId  String? @db.Uuid
  vendorId   String? @db.Uuid
  folder     String  @default("/")                       // "/Drawings/Structural"
  name       String
  category   String?                                     // Drawing / Permit / Contract / Certificate
  description String?
  currentVersion Int  @default(1)
  expiresAt  DateTime?                                   // for permits & certificates
  isConfidential Boolean @default(false)
  project  Project? @relation(fields: [projectId], references: [id], onDelete: Cascade)
  vendor   Vendor?  @relation(fields: [vendorId],  references: [id])
  versions DocumentVersion[]
  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  deletedAt DateTime?
  @@index([projectId, folder])
}

model DocumentVersion {
  id          String   @id @default(uuid()) @db.Uuid
  documentId  String   @db.Uuid
  version     Int
  fileId      String   @db.Uuid
  changeNote  String?
  uploadedById String  @db.Uuid
  document Document @relation(fields: [documentId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  @@unique([documentId, version])
}

model Comment {
  id         String  @id @default(uuid()) @db.Uuid
  orgId      String  @db.Uuid
  authorId   String  @db.Uuid
  body       String
  entityType String                                      // "Task" | "MaterialRequest" | …
  entityId   String  @db.Uuid
  parentId   String? @db.Uuid
  editedAt   DateTime?
  // convenience FKs for cascade
  projectId  String? @db.Uuid
  taskId     String? @db.Uuid
  requestId  String? @db.Uuid
  quotationId String? @db.Uuid
  snagId     String? @db.Uuid
  author   User      @relation(fields: [authorId], references: [id])
  parent   Comment?  @relation("Thread", fields: [parentId], references: [id])
  replies  Comment[] @relation("Thread")
  mentions Mention[]
  files    FileObject[] @relation("CommentFiles")
  createdAt DateTime @default(now())
  deletedAt DateTime?
  @@index([entityType, entityId, createdAt])
}

model Mention {
  id             String  @id @default(uuid()) @db.Uuid
  commentId      String  @db.Uuid
  mentionedUserId String @db.Uuid
  readAt         DateTime?
  comment Comment @relation(fields: [commentId], references: [id], onDelete: Cascade)
  user    User    @relation(fields: [mentionedUserId], references: [id], onDelete: Cascade)
  @@unique([commentId, mentionedUserId])
}

model Notification {
  id        String              @id @default(uuid()) @db.Uuid
  orgId     String              @db.Uuid
  userId    String              @db.Uuid
  type      NotificationType
  title     String
  body      String
  entityType String?
  entityId  String?             @db.Uuid
  actionUrl String?                                      // "/projects/abc/tasks/def"
  priority  TaskPriority        @default(MEDIUM)
  readAt    DateTime?
  archivedAt DateTime?
  channelsSent NotificationChannel[] @default([])
  metadata  Json?
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  createdAt DateTime @default(now())
  @@index([userId, readAt, createdAt])
}

model NotificationPreference {
  id      String              @id @default(uuid()) @db.Uuid
  userId  String              @db.Uuid
  type    NotificationType
  channels NotificationChannel[] @default([IN_APP])
  isEnabled Boolean           @default(true)
  user User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([userId, type])
}

model SystemSetting {
  id    String @id @default(uuid()) @db.Uuid
  orgId String @db.Uuid
  key   String
  value Json
  organisation Organisation @relation(fields: [orgId], references: [id])
  updatedAt DateTime @updatedAt
  @@unique([orgId, key])
}
```

---

## 9. Derived-value rules (put these in services, not in the DB)

| Field | Formula | Recomputed when |
|---|---|---|
| `Task.progressPct` | manual, or `completedSubtasks/totalSubtasks × 100` if it has subtasks | subtask or task update |
| `Phase.progressPct` | `Σ(task.progressPct × task.weight) / Σ(task.weight)` | any task in phase changes |
| `Project.progressPct` | `Σ(phase.progressPct × phase.weight) / Σ(phase.weight)`; falls back to phase estimatedCost as weight if weights are 0 | any phase changes |
| `Phase.actualCost` | `Σ CostEntry.amount where phaseId = phase.id` | cost entry write |
| `Vendor.rating` | mean of quotation-award ratings + GRN acceptance ratio | nightly job |
| `Vendor.onTimeDeliveryPct` | `receipts where receivedAt ≤ po.expectedDeliveryDate / total receipts` | nightly job |
| `Project.healthScore` | weighted: schedule variance 40%, cost variance 30%, open critical snags 20%, overdue tasks 10% | nightly job |
| `MaterialRequest.estimatedTotal` | `Σ items.estimatedTotal` | item write |
| `Invoice.status` | `paidAmount ≥ totalAmount → PAID`; `0 < paidAmount → PARTIALLY_PAID`; `dueDate < now → OVERDUE` | payment write, nightly |

Implement each as a `RecalculationService` method called inside the same Prisma transaction as the triggering write, so the number can never be stale.

---

## 10. Index & performance notes

- Composite index on every `(orgId, status)` and `(projectId, status)` pair — those are the dominant list filters.
- `@@index([dueDate, status])` on `Task` powers the "overdue tasks" KPI without a table scan.
- Add a Postgres **generated tsvector column + GIN index** for global search:
  ```sql
  ALTER TABLE "Project" ADD COLUMN search_vec tsvector
    GENERATED ALWAYS AS (to_tsvector('english', coalesce(name,'') || ' ' || coalesce(code,'') || ' ' || coalesce(location,''))) STORED;
  CREATE INDEX project_search_idx ON "Project" USING GIN (search_vec);
  ```
  Repeat for `Task`, `Material`, `Vendor`, `MaterialRequest`.
- Partial index for the hot "unread notifications" query:
  ```sql
  CREATE INDEX notif_unread_idx ON "Notification"(user_id, created_at DESC) WHERE read_at IS NULL;
  ```
- Partition `AuditLog` and `ActivityLog` by month once past ~5M rows.
- Prisma soft-delete middleware must add `deletedAt: null` to every `findMany`/`findFirst` — write it once in `PrismaService.$extends`, never per-query.