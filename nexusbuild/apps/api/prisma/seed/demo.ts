/**
 * Demo seed (07-ROADMAP-BACKLOG.md 13.8).
 *
 * Assumes the API has booted at least once so BootstrapService has created the
 * organisation, the eight system roles and the super-admin. This only adds
 * demo *content* on top of that.
 *
 * Idempotent: a marker row in SystemSetting means a second run is a no-op
 * rather than a duplicate dataset. Pass `--force` to wipe the previous demo
 * content and regenerate it.
 *
 *   pnpm --filter api prisma:seed
 *   pnpm --filter api prisma:seed -- --force
 */
import { PrismaClient, Prisma, type MaterialUnit, type TaskStatus } from "@prisma/client";
import bcrypt from "bcryptjs";

const prisma = new PrismaClient();
const MARKER_KEY = "seed.demo";
const DEMO_PASSWORD = "Demo!2345";

/** Deterministic PRNG so two runs of the seed produce the same demo. */
let seedState = 42;
function random(): number {
  seedState = (seedState * 1103515245 + 12345) % 2147483648;
  return seedState / 2147483648;
}
function pick<T>(items: readonly T[]): T {
  return items[Math.floor(random() * items.length)]!;
}
function intBetween(min: number, max: number): number {
  return Math.floor(random() * (max - min + 1)) + min;
}
function daysFromNow(days: number): Date {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(9, 0, 0, 0);
  return date;
}
function decimal(value: number): Prisma.Decimal {
  return new Prisma.Decimal(value.toFixed(2));
}

/**
 * Allocates document numbers from the same SystemSetting counters
 * `CodeService` uses at runtime. Writing codes directly would restart the
 * app's sequence at 1 and collide with the seeded rows the first time a user
 * raises a request.
 */
async function nextNumber(orgId: string, scopeKey: string): Promise<number> {
  const rows = await prisma.$queryRaw<Array<{ value: number }>>`
    INSERT INTO "SystemSetting" ("id", "orgId", "key", "value", "updatedAt")
    VALUES (gen_random_uuid(), ${orgId}::uuid, ${scopeKey}, to_jsonb(1), now())
    ON CONFLICT ("orgId", "key")
    DO UPDATE SET "value" = to_jsonb(("SystemSetting"."value"::text)::int + 1), "updatedAt" = now()
    RETURNING ("value"::text)::int AS value
  `;
  return rows[0]?.value ?? 1;
}

const YEAR = new Date().getFullYear();

async function yearlyCode(orgId: string, prefix: string): Promise<string> {
  const n = await nextNumber(orgId, `counter.${prefix.toLowerCase()}.${YEAR}`);
  return `${prefix}-${YEAR}-${String(n).padStart(4, "0")}`;
}

async function orgCode(orgId: string, prefix: string): Promise<string> {
  const n = await nextNumber(orgId, `counter.${prefix.toLowerCase()}`);
  return `${prefix}-${String(n).padStart(4, "0")}`;
}

async function projectCode(orgId: string, projectId: string, prefix: string, pad = 4): Promise<string> {
  const n = await nextNumber(orgId, `counter.${prefix.toLowerCase()}.${projectId}`);
  return `${prefix}-${String(n).padStart(pad, "0")}`;
}

const FIRST_NAMES = ["Nimal", "Kamal", "Sunil", "Ruwan", "Ajith", "Chamara", "Dilani", "Nadeesha", "Iresha", "Tharindu", "Kasun", "Sanjaya", "Malith", "Pradeep", "Anusha", "Sachini"];
const LAST_NAMES = ["Perera", "Silva", "Fernando", "Jayawardena", "Bandara", "Rathnayake", "Gunasekara", "Wickramasinghe", "Dissanayake", "Herath"];
const CITIES = ["Colombo", "Kandy", "Galle", "Negombo", "Jaffna", "Kurunegala"];

const MATERIAL_CATEGORIES = [
  { name: "Cement & Concrete", items: ["OPC Cement 50kg", "Ready Mix Concrete G25", "White Cement 40kg", "Concrete Admixture", "Grout Compound"] },
  { name: "Steel & Reinforcement", items: ["Rebar 12mm", "Rebar 16mm", "Rebar 20mm", "Binding Wire", "Steel Mesh A142", "MS Angle 50x50"] },
  { name: "Masonry", items: ["Cement Block 8in", "Cement Block 6in", "Engineering Brick", "Sand (River) cube", "Quarry Dust cube"] },
  { name: "Timber & Formwork", items: ["Plywood 18mm", "Formwork Panel", "Scaffolding Plank", "Timber Batten 2x2", "Shuttering Oil"] },
  { name: "Electrical", items: ["Cable 2.5mm 100m", "Cable 4mm 100m", "Conduit 20mm", "Distribution Board 12way", "LED Panel 18W", "Socket Outlet 13A"] },
  { name: "Plumbing", items: ["PVC Pipe 4in", "PVC Pipe 2in", "Gate Valve 2in", "Water Tank 1000L", "Floor Trap", "WC Suite"] },
  { name: "Finishes", items: ["Emulsion Paint 20L", "Enamel Paint 4L", "Floor Tile 600x600", "Wall Tile 300x600", "Tile Adhesive 20kg", "Skim Coat 40kg"] },
  { name: "Waterproofing", items: ["Bituminous Membrane Roll", "Cementitious Slurry 25kg", "PU Sealant Cartridge", "Waterproof Additive 5L"] },
  { name: "Aluminium & Glass", items: ["Aluminium Window Frame", "Glass Panel 8mm", "Glazing Gasket Roll", "Door Closer"] },
  { name: "Site Consumables", items: ["Safety Helmet", "Safety Harness", "Cutting Disc 4in", "Nails 3in kg", "Gloves pair", "Warning Tape Roll"] },
];

const UNITS: MaterialUnit[] = ["BAG", "PCS", "M3", "M2", "KG", "ROLL", "LITRE", "TON", "M"];

const VENDOR_NAMES = [
  "Lanka Steel & Hardware",
  "Ceylon Cement Distributors",
  "Metro Electrical Supplies",
  "Pinnacle Plumbing Traders",
  "Highland Timber Works",
  "Unity Tiles & Sanitary",
  "Apex Waterproofing Systems",
  "Skyline Aluminium & Glass",
  "Southern Aggregate Suppliers",
  "Fortress Safety Equipment",
  "Nexus Ready Mix",
  "Orient Paints & Coatings",
  "Delta Scaffolding Rentals",
  "Prime Reinforcement Traders",
  "Harbour Industrial Tools",
];

const PROJECTS = [
  { name: "Riverside Residencies — Tower A", type: "Residential High-rise", budget: 1_850_000_000, status: "IN_PROGRESS" as const },
  { name: "Central Business Complex", type: "Commercial", budget: 3_200_000_000, status: "IN_PROGRESS" as const },
  { name: "Galle Road Overpass", type: "Infrastructure", budget: 980_000_000, status: "IN_PROGRESS" as const },
  { name: "Kandy Hospital Extension", type: "Healthcare", budget: 1_450_000_000, status: "PLANNING" as const },
  { name: "Negombo Logistics Warehouse", type: "Industrial", budget: 620_000_000, status: "COMPLETED" as const },
];

const PHASE_TEMPLATE = ["Mobilisation & Site Setup", "Substructure & Foundations", "Superstructure", "MEP Rough-in", "Envelope & Roofing", "Internal Finishes", "External Works", "Testing & Handover"];

const TASK_TEMPLATE = [
  "Setting out and levelling",
  "Excavation to formation level",
  "Blinding and waterproofing",
  "Rebar fixing — pile caps",
  "Formwork erection",
  "Concrete pour and curing",
  "Column casting",
  "Slab reinforcement",
  "Block work — internal walls",
  "Conduit and cable pulling",
  "Plumbing riser installation",
  "Plastering and skimming",
  "Tiling — wet areas",
  "Painting — first coat",
  "Snag rectification",
  "Handover inspection",
];

async function main() {
  const force = process.argv.includes("--force");

  const org = await prisma.organisation.findFirst();
  if (!org) {
    throw new Error("No organisation found. Start the API once so BootstrapService can create the org, roles and super-admin, then re-run this seed.");
  }

  // The marker is only written on success, so a run that failed part-way
  // leaves rows behind without it — detect those too, or the retry collides on
  // the first duplicate email and can never recover on its own.
  const [marker, demoUsers] = await Promise.all([
    prisma.systemSetting.findUnique({ where: { orgId_key: { orgId: org.id, key: MARKER_KEY } } }),
    prisma.user.count({ where: { orgId: org.id, email: { contains: "@nexusbuild.test" } } }),
  ]);
  const alreadySeeded = marker !== null || demoUsers > 0;

  if (alreadySeeded && !force) {
    console.log(
      marker
        ? "Demo data already seeded — nothing to do. Re-run with --force to regenerate."
        : `Found ${demoUsers} demo user(s) from an incomplete run. Re-run with --force to clear and regenerate.`,
    );
    return;
  }
  if (alreadySeeded) {
    console.log("--force: removing previous demo content…");
    await wipeDemo(org.id);
  }

  // System roles are org-independent (orgId is null); a custom org-specific
  // role of the same key takes precedence if one exists.
  const roles = await prisma.role.findMany({
    where: { deletedAt: null, OR: [{ orgId: org.id }, { orgId: null }] },
    select: { id: true, key: true, orgId: true },
  });
  const roleId = (key: string) => {
    const role = roles.find((r) => r.key === key && r.orgId === org.id) ?? roles.find((r) => r.key === key);
    if (!role) throw new Error(`System role ${key} is missing — has BootstrapService run?`);
    return role.id;
  };

  console.log("Seeding users…");
  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
  const userPlan: Array<{ roleKey: string; count: number; designation: string; wage?: number }> = [
    { roleKey: "ADMIN", count: 2, designation: "Operations Administrator" },
    { roleKey: "PROCUREMENT", count: 3, designation: "Procurement Officer" },
    { roleKey: "PROJECT_MANAGER", count: 5, designation: "Project Manager" },
    { roleKey: "SITE_ENGINEER", count: 8, designation: "Site Engineer", wage: 9_500 },
    { roleKey: "SUPERVISOR", count: 6, designation: "Site Supervisor", wage: 6_500 },
    { roleKey: "LABOUR", count: 14, designation: "Skilled Labour", wage: 4_200 },
    { roleKey: "CLIENT", count: 2, designation: "Client Representative" },
  ];

  const usersByRole = new Map<string, string[]>();
  let userIndex = 0;

  for (const plan of userPlan) {
    const ids: string[] = [];
    for (let i = 0; i < plan.count; i += 1) {
      userIndex += 1;
      const firstName = pick(FIRST_NAMES);
      const lastName = pick(LAST_NAMES);
      const user = await prisma.user.create({
        data: {
          orgId: org.id,
          employeeCode: `EMP-${String(userIndex).padStart(4, "0")}`,
          firstName,
          lastName,
          email: `demo.${plan.roleKey.toLowerCase()}${i + 1}@nexusbuild.test`,
          passwordHash,
          emailVerifiedAt: new Date(),
          roleId: roleId(plan.roleKey),
          designation: plan.designation,
          status: "ACTIVE",
          phone: `+9477${intBetween(1000000, 9999999)}`,
          dailyWageRate: plan.wage ? decimal(plan.wage) : null,
          skillTags: plan.roleKey === "LABOUR" ? [pick(["mason", "carpenter", "steel-fixer", "electrician", "plumber", "painter"])] : [],
        },
        select: { id: true },
      });
      ids.push(user.id);
    }
    usersByRole.set(plan.roleKey, ids);
  }

  console.log("Seeding vendors…");
  const vendorIds: string[] = [];
  for (const [index, name] of VENDOR_NAMES.entries()) {
    const vendor = await prisma.vendor.create({
      data: {
        orgId: org.id,
        code: await orgCode(org.id, "VEN"),
        companyName: name,
        contactPerson: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`,
        email: `sales${index + 1}@vendor.test`,
        phone: `+9411${intBetween(1000000, 9999999)}`,
        city: pick(CITIES),
        country: "Sri Lanka",
        taxId: `VAT${intBetween(100000000, 999999999)}`,
        categories: [pick(MATERIAL_CATEGORIES).name],
        status: index === VENDOR_NAMES.length - 1 ? "BLACKLISTED" : "ACTIVE",
        paymentTerms: pick(["30 days net", "45 days net", "50% advance, 50% on delivery", "Cash on delivery"]),
        creditLimit: decimal(intBetween(2, 40) * 500_000),
        rating: decimal(3 + random() * 2),
        ratingCount: intBetween(1, 24),
      },
      select: { id: true },
    });
    vendorIds.push(vendor.id);
  }

  console.log("Seeding material catalog…");
  const materialIds: string[] = [];
  for (const category of MATERIAL_CATEGORIES) {
    const created = await prisma.materialCategory.create({
      data: { orgId: org.id, name: category.name, slug: category.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") },
      select: { id: true },
    });

    // ~30 SKUs per category: the template items, then brand/size variants on top.
    const variants = ["Grade A", "Grade B", "Premium", "Standard", "Economy", "Heavy Duty"];
    const brands = ["Tokyo Super", "Insee", "Holcim", "Melwa", "Ceylon", "Sierra"];

    for (const item of category.items) {
      for (const variant of variants) {
        const material = await prisma.material.create({
          data: {
            orgId: org.id,
            categoryId: created.id,
            vendorId: pick(vendorIds),
            sku: `${category.name.slice(0, 3).toUpperCase()}-${String(materialIds.length + 1).padStart(4, "0")}`,
            name: `${item} (${variant})`,
            brand: pick(brands),
            description: `${item} — ${variant.toLowerCase()} specification`,
            unit: pick(UNITS),
            unitPrice: decimal(intBetween(120, 48_000)),
            taxRatePct: decimal(15),
            stockQty: decimal(intBetween(0, 900)),
            reorderLevel: decimal(intBetween(20, 120)),
            leadTimeDays: intBetween(1, 21),
          },
          select: { id: true },
        });
        materialIds.push(material.id);
      }
    }
  }
  console.log(`  ${materialIds.length} materials`);

  console.log("Seeding projects, phases, tasks…");
  // ProjectsService derives its codes from a count, so start past anything already there.
  const existingProjects = await prisma.project.count({ where: { orgId: org.id, code: { startsWith: `PRJ-${YEAR}-` } } });
  const managerIds = usersByRole.get("PROJECT_MANAGER")!;
  const engineerIds = usersByRole.get("SITE_ENGINEER")!;
  const supervisorIds = usersByRole.get("SUPERVISOR")!;
  const labourIds = usersByRole.get("LABOUR")!;
  const clientIds = usersByRole.get("CLIENT")!;

  const projectRecords: Array<{ id: string; code: string; currency: string; phaseIds: string[] }> = [];
  let taskCounter = 0;

  for (const [index, spec] of PROJECTS.entries()) {
    const managerId = managerIds[index % managerIds.length]!;
    const startOffset = -180 + index * 30;

    const project = await prisma.project.create({
      data: {
        orgId: org.id,
        code: `PRJ-${YEAR}-${String(existingProjects + index + 1).padStart(3, "0")}`,
        name: spec.name,
        description: `${spec.type} project — seeded demo data.`,
        projectType: spec.type,
        status: spec.status,
        priority: pick(["MEDIUM", "HIGH", "CRITICAL"]),
        location: `${pick(CITIES)} District`,
        city: pick(CITIES),
        startDate: daysFromNow(startOffset),
        endDate: daysFromNow(startOffset + 540),
        budget: decimal(spec.budget),
        currency: "LKR",
        managerId,
        clientName: pick(["Horizon Holdings", "State Development Authority", "Meridian Group", "Cityscape Investments"]),
        clientContact: `+9411${intBetween(1000000, 9999999)}`,
        clientEmail: "client@horizon.test",
        clientUserId: clientIds[index % clientIds.length],
        tags: [spec.type.toLowerCase().replace(/\s+/g, "-")],
      },
      select: { id: true, code: true, currency: true },
    });

    const memberSpec = [
      { userId: managerId, projectRole: "MANAGER" as const },
      ...engineerIds.slice(index, index + 2).map((userId) => ({ userId, projectRole: "ENGINEER" as const })),
      ...supervisorIds.slice(index, index + 2).map((userId) => ({ userId, projectRole: "SUPERVISOR" as const })),
      ...labourIds.slice(index * 2, index * 2 + 4).map((userId) => ({ userId, projectRole: "LABOUR" as const })),
      { userId: clientIds[index % clientIds.length]!, projectRole: "CLIENT" as const },
    ];
    await prisma.projectMember.createMany({
      data: memberSpec.map((m) => ({ projectId: project.id, userId: m.userId, projectRole: m.projectRole })),
      skipDuplicates: true,
    });

    const phaseIds: string[] = [];
    const phaseCount = 5;
    let taskInProject = 0;
    for (let p = 0; p < phaseCount; p += 1) {
      const phase = await prisma.phase.create({
        data: {
          projectId: project.id,
          name: PHASE_TEMPLATE[p]!,
          sequence: p + 1,
          status: p === 0 ? "COMPLETED" : p === 1 ? "IN_PROGRESS" : "NOT_STARTED",
          startDate: daysFromNow(startOffset + p * 60),
          endDate: daysFromNow(startOffset + (p + 1) * 60),
          estimatedCost: decimal(spec.budget / phaseCount),
          weight: decimal(100 / phaseCount),
        },
        select: { id: true },
      });
      phaseIds.push(phase.id);

      for (let t = 0; t < 8; t += 1) {
        taskCounter += 1;
        taskInProject += 1;
        const status: TaskStatus = p === 0 ? "COMPLETED" : p === 1 ? pick(["IN_PROGRESS", "PENDING", "IN_REVIEW", "BLOCKED"]) : "BACKLOG";
        const progressPct = status === "COMPLETED" ? 100 : status === "IN_PROGRESS" ? intBetween(10, 90) : 0;

        const task = await prisma.task.create({
          data: {
            projectId: project.id,
            phaseId: phase.id,
            code: `TSK-${String(taskInProject).padStart(5, "0")}`,
            title: pick(TASK_TEMPLATE),
            description: "Seeded demo task.",
            status,
            priority: pick(["LOW", "MEDIUM", "HIGH", "URGENT"]),
            progressPct: decimal(progressPct),
            startDate: daysFromNow(startOffset + p * 60 + t),
            dueDate: daysFromNow(startOffset + p * 60 + t + intBetween(3, 25)),
            estimatedHours: decimal(intBetween(8, 120)),
            weight: decimal(1),
            createdById: managerId,
            completedAt: status === "COMPLETED" ? daysFromNow(startOffset + p * 60 + t + 5) : null,
          },
          select: { id: true },
        });

        const assignees = [engineerIds[(index + t) % engineerIds.length]!, labourIds[(index + t) % labourIds.length]!];
        await prisma.taskAssignee.createMany({
          data: assignees.map((userId, i) => ({ taskId: task.id, userId, isPrimary: i === 0 })),
          skipDuplicates: true,
        });
      }
    }

    projectRecords.push({ ...project, phaseIds });
  }
  console.log(`  ${PROJECTS.length} projects, ${PROJECTS.length * 5} phases, ${taskCounter} tasks`);

  console.log("Seeding budgets and costs…");
  for (const [index, project] of projectRecords.entries()) {
    const spec = PROJECTS[index]!;
    const lines = project.phaseIds.map((phaseId, p) => ({
      phaseId,
      itemCode: `BOQ-${String(p + 1).padStart(3, "0")}`,
      description: `${PHASE_TEMPLATE[p]} — measured works`,
      category: "Civil",
      quantity: decimal(1),
      unit: "LUMP_SUM" as MaterialUnit,
      rate: decimal(spec.budget / project.phaseIds.length),
      amount: decimal(spec.budget / project.phaseIds.length),
    }));

    await prisma.budget.create({
      data: {
        projectId: project.id,
        name: "Contract budget",
        version: 1,
        isActive: true,
        approvedAt: new Date(),
        totalAmount: decimal(spec.budget),
        lines: { createMany: { data: lines } },
      },
    });

    for (let m = 0; m < 6; m += 1) {
      await prisma.costEntry.create({
        data: {
          projectId: project.id,
          phaseId: project.phaseIds[m % project.phaseIds.length],
          category: pick(["Procurement", "Labour", "Equipment", "Subcontract", "Preliminaries"]),
          description: "Seeded actual cost",
          amount: decimal(intBetween(2, 30) * 1_000_000),
          incurredOn: daysFromNow(-150 + m * 25),
          sourceType: "Manual",
        },
      });
    }
  }

  console.log("Seeding procurement chain…");
  const procurementId = usersByRole.get("PROCUREMENT")![0]!;
  let requestCounter = 0;
  let rfqCounter = 0;
  let quotationCounter = 0;
  let poCounter = 0;

  for (const [index, project] of projectRecords.entries()) {
    const engineerId = engineerIds[index % engineerIds.length]!;

    for (let r = 0; r < 4; r += 1) {
      requestCounter += 1;
      const lineMaterials = [pick(materialIds), pick(materialIds), pick(materialIds)];
      const materials = await prisma.material.findMany({ where: { id: { in: lineMaterials } }, select: { id: true, unit: true, unitPrice: true } });

      const items = materials.map((material) => {
        const quantity = decimal(intBetween(10, 400));
        return {
          materialId: material.id,
          quantity,
          unit: material.unit,
          estimatedUnitPrice: material.unitPrice,
          estimatedTotal: quantity.mul(material.unitPrice),
        };
      });
      const estimatedTotal = items.reduce((sum, i) => sum.add(i.estimatedTotal), new Prisma.Decimal(0));

      // r=0 draft, r=1 pending approval, r=2 approved → full chain, r=3 delivered
      const stage = r;
      const status = stage === 0 ? "DRAFT" : stage === 1 ? "PENDING_APPROVAL" : stage === 2 ? "APPROVED" : "DELIVERED";

      const request = await prisma.materialRequest.create({
        data: {
          orgId: org.id,
          projectId: project.id,
          phaseId: project.phaseIds[r % project.phaseIds.length],
          code: await yearlyCode(org.id, "MR"),
          title: `${pick(["Rebar", "Cement", "Electrical", "Plumbing", "Finishes"])} package — ${pick(PHASE_TEMPLATE)}`,
          status,
          priority: pick(["MEDIUM", "HIGH", "URGENT"]),
          requiredByDate: daysFromNow(intBetween(7, 45)),
          deliveryLocation: "Main site store",
          justification: "Required for the current work front.",
          requestedById: engineerId,
          submittedAt: stage === 0 ? null : daysFromNow(-intBetween(5, 40)),
          approvedAt: stage >= 2 ? daysFromNow(-intBetween(2, 20)) : null,
          estimatedTotal,
          currency: "LKR",
          items: { createMany: { data: items } },
        },
        select: { id: true, code: true, title: true },
      });

      if (stage === 1) {
        await prisma.approval.create({
          data: { entityType: "MaterialRequest", entityId: request.id, requestId: request.id, step: 1, approverRoleId: roleId("PROJECT_MANAGER"), status: "PENDING", thresholdAmount: decimal(0) },
        });
      }
      if (stage >= 2) {
        await prisma.approval.create({
          data: {
            entityType: "MaterialRequest",
            entityId: request.id,
            requestId: request.id,
            step: 1,
            approverRoleId: roleId("PROJECT_MANAGER"),
            approverId: managerIds[index % managerIds.length],
            status: "APPROVED",
            decidedAt: daysFromNow(-intBetween(2, 20)),
            comment: "Approved for procurement.",
            thresholdAmount: decimal(0),
          },
        });
      }

      // Full RFQ → quotation → award → PO → receipt chain for the last request.
      if (stage === 3) {
        rfqCounter += 1;
        const invitedVendors = [vendorIds[0]!, vendorIds[1]!, vendorIds[2]!];
        const rfq = await prisma.rfq.create({
          data: {
            orgId: org.id,
            projectId: project.id,
            requestId: request.id,
            code: await yearlyCode(org.id, "RFQ"),
            title: `RFQ for ${request.title}`,
            scope: "Supply and deliver to site as per the attached schedule.",
            terms: "Prices to remain firm for 30 days. Delivery to site included.",
            status: "AWARDED",
            issuedAt: daysFromNow(-30),
            dueAt: daysFromNow(-20),
            closedAt: daysFromNow(-18),
            vendors: { createMany: { data: invitedVendors.map((vendorId) => ({ vendorId, respondedAt: daysFromNow(-22) })) } },
          },
          select: { id: true },
        });

        const requestItems = await prisma.materialRequestItem.findMany({ where: { requestId: request.id }, include: { material: { select: { name: true } } } });
        let awardedQuotationId: string | null = null;

        for (const [v, vendorId] of invitedVendors.entries()) {
          quotationCounter += 1;
          // Each vendor quotes a different margin so the comparison matrix has something to show.
          const margin = 1 + (v - 1) * 0.08;
          const quotationItems = requestItems.map((item) => {
            const unitPrice = item.estimatedUnitPrice.mul(decimal(margin));
            return {
              materialId: item.materialId,
              description: item.material?.name ?? "Item",
              quantity: item.quantity,
              unit: item.unit,
              unitPrice,
              taxRatePct: decimal(15),
              lineTotal: item.quantity.mul(unitPrice),
              leadTimeDays: intBetween(3, 20),
            };
          });
          const subtotal = quotationItems.reduce((sum, i) => sum.add(i.lineTotal), new Prisma.Decimal(0));
          const taxAmount = subtotal.mul(decimal(0.15));

          const isWinner = v === 0;
          const quotation = await prisma.quotation.create({
            data: {
              orgId: org.id,
              projectId: project.id,
              rfqId: rfq.id,
              vendorId,
              code: await yearlyCode(org.id, "QT"),
              title: `Quotation for ${request.code}`,
              status: isWinner ? "AWARDED" : "REJECTED",
              quotedAt: daysFromNow(-22),
              validUntil: daysFromNow(30),
              deliveryDays: intBetween(3, 21),
              subtotal,
              taxAmount,
              totalAmount: subtotal.add(taxAmount),
              currency: "LKR",
              paymentTerms: "30 days net",
              warrantyTerms: "12 months against manufacturing defects",
              awardedAt: isWinner ? daysFromNow(-18) : null,
              awardedById: isWinner ? procurementId : null,
              rejectionReason: isWinner ? null : "Higher than the awarded quotation.",
              items: { createMany: { data: quotationItems } },
            },
            select: { id: true, subtotal: true, taxAmount: true, totalAmount: true },
          });
          if (isWinner) awardedQuotationId = quotation.id;
        }

        await prisma.rfq.update({ where: { id: rfq.id }, data: { awardedQuotationId } });

        poCounter += 1;
        const winning = await prisma.quotation.findUniqueOrThrow({ where: { id: awardedQuotationId! }, include: { items: true } });
        const po = await prisma.purchaseOrder.create({
          data: {
            orgId: org.id,
            projectId: project.id,
            vendorId: invitedVendors[0]!,
            quotationId: winning.id,
            code: await yearlyCode(org.id, "PO"),
            status: "RECEIVED",
            issuedAt: daysFromNow(-16),
            expectedDeliveryDate: daysFromNow(-6),
            deliveryAddress: "Main site store",
            paymentTerms: "30 days net",
            currency: "LKR",
            subtotal: winning.subtotal,
            taxAmount: winning.taxAmount,
            totalAmount: winning.totalAmount,
            issuedById: procurementId,
            items: {
              createMany: {
                data: winning.items.map((item) => ({
                  materialId: item.materialId,
                  description: item.description,
                  quantity: item.quantity,
                  unit: item.unit,
                  unitPrice: item.unitPrice,
                  taxRatePct: item.taxRatePct,
                  lineTotal: item.lineTotal,
                  receivedQty: item.quantity,
                })),
              },
            },
          },
          select: { id: true, code: true, items: true },
        });

        const receipt = await prisma.goodsReceipt.create({
          data: {
            poId: po.id,
            projectId: project.id,
            code: await yearlyCode(org.id, "GRN"),
            status: "ACCEPTED",
            receivedAt: daysFromNow(-7),
            receivedById: engineerId,
            deliveryNoteNo: `DN-${intBetween(10000, 99999)}`,
            vehicleNo: `WP-${pick(["CAB", "CAA", "PB"])}-${intBetween(1000, 9999)}`,
            items: {
              createMany: {
                data: po.items.map((item) => ({ poItemId: item.id, receivedQty: item.quantity, acceptedQty: item.quantity, rejectedQty: decimal(0) })),
              },
            },
          },
          select: { id: true },
        });

        // Stock lands in the project store, with the movement trail behind it.
        for (const item of po.items) {
          if (!item.materialId) continue;
          const inventoryItem = await prisma.inventoryItem.upsert({
            where: { projectId_materialId_storeLocation: { projectId: project.id, materialId: item.materialId, storeLocation: "Main store" } },
            update: { quantity: { increment: item.quantity } },
            create: { projectId: project.id, materialId: item.materialId, storeLocation: "Main store", quantity: item.quantity },
            select: { id: true, quantity: true },
          });
          await prisma.inventoryMovement.create({
            data: {
              inventoryItemId: inventoryItem.id,
              type: "IN",
              quantity: item.quantity,
              balanceAfter: inventoryItem.quantity,
              referenceType: "GoodsReceipt",
              referenceId: receipt.id,
              performedById: engineerId,
            },
          });
        }

        await prisma.invoice.create({
          data: {
            orgId: org.id,
            projectId: project.id,
            vendorId: invitedVendors[0]!,
            poId: po.id,
            code: await yearlyCode(org.id, "INV"),
            direction: "PAYABLE",
            status: "PARTIALLY_PAID",
            issueDate: daysFromNow(-6),
            dueDate: daysFromNow(24),
            subtotal: winning.subtotal,
            taxAmount: winning.taxAmount,
            totalAmount: winning.totalAmount,
            paidAmount: winning.totalAmount.div(2),
            currency: "LKR",
            items: { createMany: { data: winning.items.map((i) => ({ description: i.description, quantity: i.quantity, unitPrice: i.unitPrice, taxRatePct: i.taxRatePct, lineTotal: i.lineTotal })) } },
          },
        });
      }
    }

    // A project-specific fabricated item, the case the catalog can't express.
    await prisma.specialItem.create({
      data: {
        projectId: project.id,
        phaseId: project.phaseIds[4],
        name: "Custom Curtain Wall System — Atrium",
        description: "Structurally glazed unitised curtain wall to the atrium elevation, fabricated to the approved shop drawings.",
        specification: "6mm HS outer / 12mm cavity / 6mm HS inner, PPC aluminium framing to RAL 7016.",
        unit: "M2",
        quantity: decimal(intBetween(180, 640)),
        estimatedCost: decimal(intBetween(20, 60) * 1_000_000),
        requiredByDate: daysFromNow(intBetween(60, 180)),
        justification: "Non-standard geometry — no catalog equivalent.",
        isCustomFabrication: true,
      },
    });
  }
  console.log(`  ${requestCounter} requests, ${rfqCounter} RFQs, ${quotationCounter} quotations, ${poCounter} POs`);

  console.log("Seeding site operations, quality and safety…");
  for (const [index, project] of projectRecords.entries()) {
    const engineerId = engineerIds[index % engineerIds.length]!;
    const supervisorId = supervisorIds[index % supervisorIds.length]!;
    const projectLabour = labourIds.slice(index * 2, index * 2 + 4);

    for (let d = 1; d <= 10; d += 1) {
      const date = daysFromNow(-d);
      date.setHours(0, 0, 0, 0);

      await prisma.dailyReport.create({
        data: {
          projectId: project.id,
          date,
          reportedById: engineerId,
          weather: pick(["Clear", "Overcast", "Light rain", "Heavy rain", "Humid"]),
          temperatureC: intBetween(24, 34),
          manpowerCount: intBetween(18, 65),
          workDone: "Progressed the current work front as per programme.",
          issues: d % 4 === 0 ? "Material delivery delayed by half a day." : null,
        },
      });

      for (const labourId of projectLabour) {
        await prisma.attendance.upsert({
          where: { projectId_userId_date: { projectId: project.id, userId: labourId, date } },
          update: {},
          create: {
            projectId: project.id,
            userId: labourId,
            date,
            status: d % 7 === 0 ? "ABSENT" : "PRESENT",
            checkInAt: d % 7 === 0 ? null : new Date(date.getTime() + 7 * 3600_000),
            checkOutAt: d % 7 === 0 ? null : new Date(date.getTime() + 17 * 3600_000),
            markedById: supervisorId,
          },
        });

        if (d % 7 !== 0) {
          await prisma.timeLog.create({
            data: { projectId: project.id, userId: labourId, date, hours: decimal(8), isApproved: d > 3, approvedById: d > 3 ? supervisorId : null },
          });
        }
      }
    }

    const inspection = await prisma.inspection.create({
      data: {
        projectId: project.id,
        phaseId: project.phaseIds[1],
        code: await projectCode(org.id, project.id, "INS"),
        title: "Reinforcement inspection — pile caps",
        type: "Structural",
        scheduledAt: daysFromNow(-12),
        inspectedAt: daysFromNow(-11),
        inspectorId: engineerId,
        result: index % 2 === 0 ? "PASS" : "FAIL",
        remarks: "Checked against approved drawings.",
        items: {
          createMany: {
            data: [
              { sequence: 1, label: "Bar diameter and spacing as per drawing", isChecked: true, result: "PASS" },
              { sequence: 2, label: "Cover blocks in place", isChecked: true, result: index % 2 === 0 ? "PASS" : "FAIL" },
              { sequence: 3, label: "Lap lengths adequate", isChecked: true, result: "PASS" },
              { sequence: 4, label: "Formwork clean and oiled", isChecked: true, result: "PASS" },
            ],
          },
        },
      },
      select: { id: true },
    });

    for (let s = 0; s < 3; s += 1) {
      await prisma.snag.create({
        data: {
          projectId: project.id,
          inspectionId: s === 0 ? inspection.id : null,
          code: await projectCode(org.id, project.id, "SNG"),
          title: pick(["Honeycombing to column face", "Cover blocks missing", "Paint finish uneven", "Tile lippage beyond tolerance", "Conduit not capped"]),
          description: "Raised from site walkthrough.",
          location: `Level ${intBetween(1, 12)}, Grid ${pick(["A", "B", "C", "D"])}${intBetween(1, 9)}`,
          severity: pick(["MINOR", "MAJOR", "CRITICAL"]),
          status: pick(["OPEN", "IN_PROGRESS", "RESOLVED"]),
          assignedToId: pick(projectLabour.length > 0 ? projectLabour : labourIds),
          dueDate: daysFromNow(intBetween(3, 20)),
        },
      });
    }

    await prisma.safetyIncident.create({
      data: {
        projectId: project.id,
        code: await projectCode(org.id, project.id, "INC"),
        occurredAt: daysFromNow(-intBetween(5, 60)),
        location: "Scaffold access, east elevation",
        severity: pick(["NEAR_MISS", "MINOR", "MAJOR"]),
        description: "Loose scaffold board dislodged during material handling. No injury.",
        personsInvolved: [{ name: `${pick(FIRST_NAMES)} ${pick(LAST_NAMES)}`, role: "Labour" }],
        immediateAction: "Area cordoned off and board refixed.",
        rootCause: "Board not secured after previous shift.",
        correctiveAction: "Toolbox talk delivered; scaffold inspection frequency increased.",
        reportedById: supervisorId,
      },
    });
  }

  console.log("Seeding equipment…");
  const equipmentSpec = [
    { name: "Tower Crane 50m", type: "Lifting" },
    { name: "Concrete Pump Truck", type: "Concreting" },
    { name: "Excavator 20T", type: "Earthworks" },
    { name: "Backhoe Loader", type: "Earthworks" },
    { name: "Generator 250kVA", type: "Power" },
    { name: "Scissor Lift 12m", type: "Access" },
    { name: "Plate Compactor", type: "Compaction" },
    { name: "Total Station", type: "Survey" },
  ];
  for (const [index, spec] of equipmentSpec.entries()) {
    const equipment = await prisma.equipment.create({
      data: {
        orgId: org.id,
        code: await orgCode(org.id, "EQP"),
        name: spec.name,
        type: spec.type,
        serialNo: `SN-${intBetween(100000, 999999)}`,
        status: index < projectRecords.length ? "ALLOCATED" : "AVAILABLE",
        purchaseDate: daysFromNow(-intBetween(400, 2000)),
        purchaseCost: decimal(intBetween(2, 90) * 1_000_000),
        hourlyRate: decimal(intBetween(1500, 18000)),
        nextServiceDate: daysFromNow(intBetween(10, 120)),
      },
      select: { id: true },
    });

    if (index < projectRecords.length) {
      await prisma.equipmentAllocation.create({
        data: { equipmentId: equipment.id, projectId: projectRecords[index]!.id, allocatedFrom: daysFromNow(-intBetween(20, 120)), notes: "Seeded allocation." },
      });
    }
  }

  await prisma.systemSetting.upsert({
    where: { orgId_key: { orgId: org.id, key: MARKER_KEY } },
    update: { value: { seededAt: new Date().toISOString() } },
    create: { orgId: org.id, key: MARKER_KEY, value: { seededAt: new Date().toISOString() } },
  });

  console.log(`\nDemo seed complete. Every demo user's password is: ${DEMO_PASSWORD}`);
  console.log("Sign in as demo.project_manager1@nexusbuild.test, demo.procurement1@nexusbuild.test, demo.site_engineer1@nexusbuild.test, demo.labour1@nexusbuild.test …");
}

/**
 * Removes seeded content while leaving the bootstrapped org, roles and
 * super-admin intact. Order matters: children before parents, since only some
 * relations cascade.
 */
async function wipeDemo(orgId: string) {
  await prisma.inventoryMovement.deleteMany({ where: { inventoryItem: { project: { orgId } } } });
  await prisma.inventoryItem.deleteMany({ where: { project: { orgId } } });
  await prisma.goodsReceipt.deleteMany({ where: { po: { orgId } } });
  await prisma.payment.deleteMany({ where: { invoice: { orgId } } });
  await prisma.invoice.deleteMany({ where: { orgId } });
  await prisma.purchaseOrder.deleteMany({ where: { orgId } });
  await prisma.quotation.deleteMany({ where: { orgId } });
  await prisma.rfq.deleteMany({ where: { orgId } });
  await prisma.approval.deleteMany({ where: { request: { orgId } } });
  await prisma.materialRequest.deleteMany({ where: { orgId } });
  await prisma.specialItem.deleteMany({ where: { project: { orgId } } });
  await prisma.costEntry.deleteMany({ where: { project: { orgId } } });
  await prisma.budget.deleteMany({ where: { project: { orgId } } });
  await prisma.variationOrder.deleteMany({ where: { project: { orgId } } });
  await prisma.snag.deleteMany({ where: { project: { orgId } } });
  await prisma.inspection.deleteMany({ where: { project: { orgId } } });
  await prisma.safetyIncident.deleteMany({ where: { project: { orgId } } });
  await prisma.equipmentAllocation.deleteMany({ where: { equipment: { orgId } } });
  await prisma.equipment.deleteMany({ where: { orgId } });
  await prisma.timeLog.deleteMany({ where: { user: { orgId } } });
  await prisma.attendance.deleteMany({ where: { project: { orgId } } });
  await prisma.dailyReport.deleteMany({ where: { project: { orgId } } });
  await prisma.task.deleteMany({ where: { project: { orgId } } });
  await prisma.phase.deleteMany({ where: { project: { orgId } } });
  await prisma.projectMember.deleteMany({ where: { project: { orgId } } });
  await prisma.project.deleteMany({ where: { orgId } });
  await prisma.material.deleteMany({ where: { orgId } });
  await prisma.materialCategory.deleteMany({ where: { orgId } });
  await prisma.vendor.deleteMany({ where: { orgId } });
  await prisma.notification.deleteMany({ where: { orgId, user: { email: { contains: "@nexusbuild.test" } } } });
  await prisma.user.deleteMany({ where: { orgId, email: { contains: "@nexusbuild.test" } } });
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
