import { PrismaClient, AttendanceStatus, EnquiryStage, SessionStatus, SessionType } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { storageProvider } from '../src/providers/storage.provider.js';

const prisma = new PrismaClient();
const IST_MS = 330 * 60 * 1000;

function istTodayStr(): string {
  return new Date(Date.now() + IST_MS).toISOString().slice(0, 10);
}

function addDays(dateStr: string, days: number): string {
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function istAt(dateStr: string, timeStr: string): Date {
  return new Date(`${dateStr}T${timeStr}+05:30`);
}

async function main() {
  console.log('Seeding EduPulse database...');
  const today = istTodayStr();

  // 1. Admin Users
  const admins = [
    { name: 'Super Admin', email: 'admin@edupulse.in', pass: 'Admin@123', role: 'SUPER_ADMIN' as const },
    { name: 'Priya Staff', email: 'staff@edupulse.in', pass: 'Staff@123', role: 'STAFF' as const },
    { name: 'Dr. Mehta Faculty', email: 'faculty@edupulse.in', pass: 'Faculty@123', role: 'FACULTY' as const },
  ];
  for (const a of admins) {
    await prisma.adminUser.upsert({
      where: { email: a.email },
      create: {
        name: a.name,
        email: a.email,
        passwordHash: await bcrypt.hash(a.pass, 10),
        role: a.role,
      },
      update: {},
    });
  }

  // 2. System Settings
  await prisma.systemSettings.upsert({
    where: { id: 'default' },
    create: {
      id: 'default',
      instituteName: 'EduPulse Academy',
      instituteAddress: 'Boring Road, Patna, Bihar 800001',
      institutePhone: '+91 612 250 1234',
      instituteEmail: 'support@edupulse.in',
      instituteGstin: '10AABCE1234F1Z5',
      primaryBrandColor: '#2563EB',
      phoneOtpEnabled: true,
      onlineExamsEnabled: true,
      focusModeEnabled: true,
      gamifiedBadgesEnabled: true,
      weeklyFocusGoalMinutes: 600,
    },
    update: {},
  });

  // 3. Batches
  const batchConfigs = [
    { name: 'JEE Adv 2027 - A', course: 'JEE Advanced (2-year classroom)', academicYear: 2027 },
    { name: 'NEET 2027 - B', course: 'NEET UG (2-year classroom)', academicYear: 2027 },
    { name: 'Class 10 Foundation', course: 'Class 10 Board + NTSE Foundation', academicYear: 2027 },
  ];
  const batches = [];
  for (const b of batchConfigs) {
    const row = await prisma.batch.upsert({
      where: { name: b.name },
      create: b,
      update: { course: b.course, academicYear: b.academicYear },
    });
    batches.push(row);
  }
  const [jeeBatch, neetBatch, fndBatch] = batches as [typeof batches[0], typeof batches[0], typeof batches[0]];

  // 4. Students (~40 across 3 batches, starting with Aarav Sharma EP-2027-001)
  const studentPasswordHash = await bcrypt.hash('Student@123', 10);
  const firstNames = [
    'Aarav', 'Vivaan', 'Aditya', 'Vihaan', 'Arjun', 'Sai', 'Reyansh', 'Ayaan', 'Krishna', 'Ishaan',
    'Ananya', 'Diya', 'Saanvi', 'Aadhya', 'Kiara', 'Pari', 'Myra', 'Riya', 'Navya', 'Prisha',
    'Rohan', 'Kabir', 'Aryan', 'Dhruv', 'Karan', 'Meera', 'Tanvi', 'Sneha', 'Pooja', 'Neha',
    'Harsh', 'Yash', 'Manav', 'Dev', 'Ritvik', 'Shruti', 'Nisha', 'Simran', 'Kriti', 'Tanya',
  ];
  const lastNames = ['Sharma', 'Verma', 'Singh', 'Patel', 'Kumar', 'Jha', 'Mishra', 'Gupta', 'Yadav', 'Roy'];

  const students = [];
  for (let i = 0; i < 40; i += 1) {
    const rollNo = `EP-2027-${String(i + 1).padStart(3, '0')}`;
    const name = i === 0 ? 'Aarav Sharma' : `${firstNames[i]} ${lastNames[i % lastNames.length]}`;
    const mobile = i === 0 ? '+919876543210' : `+91987654${String(3210 + i).padStart(4, '0')}`;
    const email = i === 0 ? 'aarav.sharma@example.com' : `student.${i + 1}@edupulse.in`;
    const batch = i < 15 ? jeeBatch : i < 28 ? neetBatch : fndBatch;
    const guardianName = i === 0 ? 'Rakesh Sharma' : `Parent of ${firstNames[i]}`;

    const student = await prisma.student.upsert({
      where: { rollNo },
      create: {
        name,
        rollNo,
        batchId: batch.id,
        mobile,
        email,
        passwordHash: studentPasswordHash,
        guardianName,
        language: 'en',
        idCardValidTill: new Date('2027-05-31T23:59:59+05:30'),
        joinedAt: istAt(addDays(today, -180), '09:00:00'),
      },
      update: {},
    });
    students.push({ ...student, batchIndex: i < 15 ? 0 : i < 28 ? 1 : 2 });
  }

  await prisma.sequenceCounter.upsert({
    where: { key: 'roll_2027' },
    create: { key: 'roll_2027', value: 40 },
    update: { value: 40 },
  });

  const aarav = students[0]!;

  // 5. Badge Definitions
  const badgeSeeds = [
    {
      code: 'PHYSICS_ACE',
      title: 'Physics Ace',
      description: 'Score 85% or more in a Physics unit test.',
      icon: 'trophy' as const,
      ruleType: 'PHYSICS_ACE',
      threshold: 85,
    },
    {
      code: 'STREAK_7',
      title: '7-Day Streak',
      description: 'Complete 25+ focus minutes for 7 consecutive days.',
      icon: 'flame' as const,
      ruleType: 'STREAK_7',
      threshold: 7,
    },
    {
      code: 'TOP_5_PCT',
      title: 'Top 5%',
      description: 'Rank in the top 5% of your batch in a published exam.',
      icon: 'medal' as const,
      ruleType: 'TOP_5_PCT',
      threshold: 5,
    },
    {
      code: 'EARLY_BIRD',
      title: 'Early Bird',
      description: 'Complete 5 or more focus sessions.',
      icon: 'sun' as const,
      ruleType: 'EARLY_BIRD',
      threshold: 5,
    },
    {
      code: 'RISING_STAR',
      title: 'Rising Star',
      description: 'Improve your exam score by 10% or more across consecutive tests.',
      icon: 'rocket' as const,
      ruleType: 'RISING_STAR',
      threshold: 10,
    },
  ];
  const badges = [];
  for (const b of badgeSeeds) {
    badges.push(
      await prisma.badgeDefinition.upsert({
        where: { code: b.code },
        create: b,
        update: { title: b.title, description: b.description, icon: b.icon },
      }),
    );
  }

  // Unlock 3 badges for Aarav
  for (const b of badges.slice(0, 3)) {
    await prisma.studentBadge.upsert({
      where: { studentId_badgeId: { studentId: aarav.id, badgeId: b.id } },
      create: { studentId: aarav.id, badgeId: b.id, unlockedAt: istAt(addDays(today, -3), '18:00:00') },
      update: {},
    });
  }

  // 6. Focus Sessions (14-day active streak for Aarav)
  const existingFocus = await prisma.focusSession.count({ where: { studentId: aarav.id } });
  if (existingFocus === 0) {
    for (let d = 14; d >= 1; d -= 1) {
      const dateStr = addDays(today, -d);
      await prisma.focusSession.create({
        data: {
          studentId: aarav.id,
          clientSessionId: `seed-focus-${dateStr}`,
          startedAt: istAt(dateStr, '19:00:00'),
          completedAt: istAt(dateStr, '19:45:00'),
          focusMinutes: 45,
          pausedSeconds: 0,
          breakMinutes: 5,
          countedTowardStreak: true,
          streakDate: dateStr,
        },
      });
    }
  }

  // 7. Sessions (current month history + today & tomorrow) & Current-month Attendance
  const existingSessions = await prisma.classSession.count();
  if (existingSessions === 0) {
    const subjectsByBatch = [
      ['Physics', 'Chemistry', 'Mathematics'],
      ['Physics', 'Chemistry', 'Biology'],
      ['Science', 'Mathematics', 'English'],
    ];
    const topics = ['Electrostatics', 'Thermodynamics', 'Calculus & Limits', 'Organic Mechanisms', 'Optics', 'Genetics'];

    // Past 12 days in current month for attendance
    for (let offset = -12; offset <= 1; offset += 1) {
      const dStr = addDays(today, offset);
      for (let bIdx = 0; bIdx < batches.length; bIdx += 1) {
        const batch = batches[bIdx]!;
        const subj = subjectsByBatch[bIdx]![Math.abs(offset) % 3]!;
        const session = await prisma.classSession.create({
          data: {
            batchId: batch.id,
            type: SessionType.CLASS,
            subject: subj,
            topic: topics[Math.abs(offset) % topics.length]!,
            room: `Room ${201 + bIdx}`,
            faculty: bIdx === 0 ? 'Dr. Mehta' : bIdx === 1 ? 'Dr. Verma' : 'Prof. Sinha',
            startTime: istAt(dStr, '09:00:00'),
            endTime: istAt(dStr, '11:00:00'),
            status: SessionStatus.SCHEDULED,
          },
        });

        // Today's extra study sprint & evening class
        if (offset === 0) {
          await prisma.classSession.create({
            data: {
              batchId: batch.id,
              type: SessionType.STUDY_SPRINT,
              subject: 'Study Sprint',
              topic: 'Solo Practice',
              room: null,
              faculty: null,
              startTime: istAt(dStr, '16:00:00'),
              endTime: istAt(dStr, '17:30:00'),
              status: SessionStatus.SCHEDULED,
            },
          });
        }

        // Mark attendance for past sessions (offset < 0)
        if (offset < 0) {
          const batchStudents = students.filter((s) => s.batchIndex === bIdx);
          for (let si = 0; si < batchStudents.length; si += 1) {
            const st = batchStudents[si]!;
            const status: AttendanceStatus =
              (si + Math.abs(offset)) % 13 === 0
                ? 'ABSENT'
                : (si + Math.abs(offset)) % 11 === 0
                  ? 'LATE'
                  : 'PRESENT';
            await prisma.attendanceRecord.create({
              data: {
                sessionId: session.id,
                studentId: st.id,
                status,
                markedAt: istAt(dStr, '09:15:00'),
              },
            });
          }
        }
      }
    }
  }

  // 8. 8 Exams with Scores & Subject-Wise Sections
  const existingExams = await prisma.exam.count();
  if (existingExams === 0) {
    const examDefs = [
      { batch: jeeBatch, title: 'JEE Adv Unit Test 1', subject: 'Physics', daysAgo: 150, max: 300, sections: ['Physics', 'Chemistry', 'Mathematics'] },
      { batch: jeeBatch, title: 'JEE Adv Part Test 1', subject: 'Physics & Chemistry', daysAgo: 120, max: 300, sections: ['Physics', 'Chemistry', 'Mathematics'] },
      { batch: jeeBatch, title: 'JEE Adv Cumulative 1', subject: 'PCM', daysAgo: 90, max: 300, sections: ['Physics', 'Chemistry', 'Mathematics'] },
      { batch: jeeBatch, title: 'JEE Adv Part Test 2', subject: 'PCM', daysAgo: 45, max: 300, sections: ['Physics', 'Chemistry', 'Mathematics'] },
      { batch: jeeBatch, title: 'Full Syllabus Mock 1', subject: 'PCM', daysAgo: 20, max: 300, sections: ['Physics', 'Chemistry', 'Mathematics'] },
      { batch: jeeBatch, title: 'Full Syllabus Mock 2', subject: 'PCM', daysAgo: 5, max: 300, sections: ['Physics', 'Chemistry', 'Mathematics'] },
      { batch: neetBatch, title: 'NEET Grand Test 1', subject: 'PCB', daysAgo: 30, max: 720, sections: ['Physics', 'Chemistry', 'Biology'] },
      { batch: fndBatch, title: 'Foundation Term Test 1', subject: 'Science & Maths', daysAgo: 15, max: 100, sections: ['Science', 'Mathematics', 'English'] },
    ];

    for (let ei = 0; ei < examDefs.length; ei += 1) {
      const def = examDefs[ei]!;
      const examDate = istAt(addDays(today, -def.daysAgo), '10:00:00');
      const exam = await prisma.exam.create({
        data: {
          batchId: def.batch.id,
          title: def.title,
          subject: def.subject,
          date: examDate,
          maxScore: def.max,
          isPublished: true,
          publishedAt: istAt(addDays(today, -def.daysAgo + 2), '18:00:00'),
        },
      });

      const batchStudents = students.filter((s) => s.batchId === def.batch.id);
      const secMax = Math.round(def.max / def.sections.length);
      const scored = batchStudents.map((st, idx) => {
        const baseRatio = st.id === aarav.id ? 0.72 + ei * 0.025 : 0.55 + ((idx * 7 + ei * 3) % 35) / 100;
        const clampedRatio = Math.min(0.95, baseRatio);
        const secScores = def.sections.map((secName, sIdx) => {
          const sRatio = Math.min(0.96, clampedRatio + (sIdx === 0 ? 0.04 : -0.02));
          const sScore = Math.round(secMax * sRatio);
          return {
            subject: secName,
            score: sScore,
            maxScore: secMax,
            correct: Math.round(sScore / 4),
            incorrect: 2 + sIdx,
            unattempted: 3,
          };
        });
        const total = secScores.reduce((sum, s) => sum + s.score, 0);
        return { student: st, total, secScores };
      });

      scored.sort((a, b) => b.total - a.total);
      for (let rank = 0; rank < scored.length; rank += 1) {
        const entry = scored[rank]!;
        const pct = Number(((entry.total / def.max) * 100).toFixed(1));
        await prisma.examResult.create({
          data: {
            examId: exam.id,
            studentId: entry.student.id,
            score: entry.total,
            maxScore: def.max,
            percentage: pct,
            batchRank: rank + 1,
            batchSize: scored.length,
            sections: { create: entry.secScores },
          },
        });
      }
    }
  }

  // 9. 6 Months of Fee Installments & Receipts
  const existingInstallments = await prisma.feeInstallment.count();
  if (existingInstallments === 0) {
    let receiptSeq = 0;
    for (let si = 0; si < students.length; si += 1) {
      const st = students[si]!;
      const insSpecs = [
        { title: 'Installment 1', amount: 3750000, dueDays: -150, paid: true },
        { title: 'Installment 2', amount: 3750000, dueDays: -60, paid: true },
        { title: 'Installment 3', amount: 3750000, dueDays: si % 5 === 0 ? -5 : 5, paid: false },
        { title: 'Installment 4', amount: 3750000, dueDays: 65, paid: false },
      ];

      for (const spec of insSpecs) {
        const dueDate = istAt(addDays(today, spec.dueDays), '12:00:00');
        const paidAt = spec.paid ? istAt(addDays(today, spec.dueDays - 2), '14:30:00') : null;
        const ins = await prisma.feeInstallment.create({
          data: {
            studentId: st.id,
            title: spec.title,
            amountPaise: spec.amount,
            dueDate,
            paidAt,
          },
        });
        if (spec.paid && paidAt) {
          receiptSeq += 1;
          await prisma.feeReceipt.create({
            data: {
              number: `EPA-${String(receiptSeq).padStart(4, '0')}`,
              installmentId: ins.id,
              studentId: st.id,
              amountPaise: spec.amount,
              paidAt,
              method: receiptSeq % 2 === 0 ? 'UPI' : 'CARD',
              paymentId: `pay_seed_${receiptSeq}`,
            },
          });
        }
      }
    }
    await prisma.sequenceCounter.upsert({
      where: { key: 'receipt' },
      create: { key: 'receipt', value: receiptSeq },
      update: { value: receiptSeq },
    });
  }

  // 10. Notices (including 1 URGENT)
  const existingNotices = await prisma.notice.count();
  if (existingNotices === 0) {
    await prisma.notice.createMany({
      data: [
        {
          title: 'Saturday Physics test moved to 10:00 AM',
          body: 'The Physics part test now starts at 10:00 AM in Hall B. Please arrive 15 minutes early with your ID card.',
          category: 'Exam',
          priority: 'URGENT',
          batchId: jeeBatch.id,
          publishedAt: istAt(today, '07:30:00'),
        },
        {
          title: 'Diwali Vacation & Doubt Clearing Schedule',
          body: 'Extra doubt-clearing counters will remain open from 10:00 AM to 2:00 PM this week.',
          category: 'General',
          priority: 'NORMAL',
          batchId: null,
          publishedAt: istAt(addDays(today, -2), '11:00:00'),
        },
        {
          title: 'Updated Formula Sheet for Electrostatics',
          body: 'Collect the printed formula booklet from the academic desk after morning class.',
          category: 'Academic',
          priority: 'NORMAL',
          batchId: jeeBatch.id,
          publishedAt: istAt(addDays(today, -5), '16:00:00'),
        },
      ],
    });
  }

  // 11. Enquiries across all stages
  const existingEnquiries = await prisma.enquiry.count();
  if (existingEnquiries === 0) {
    const enquirySeeds: Array<{
      studentName: string;
      mobile: string;
      guardianName: string;
      courseInterest: string;
      stage: EnquiryStage;
      batchId: string;
    }> = [
      { studentName: 'Kunal Raj', mobile: '+919800001101', guardianName: 'Sanjay Raj', courseInterest: 'JEE Advanced', stage: 'NEW', batchId: jeeBatch.id },
      { studentName: 'Nandini Kumari', mobile: '+919800001102', guardianName: 'Alok Kumar', courseInterest: 'NEET UG', stage: 'CONTACTED', batchId: neetBatch.id },
      { studentName: 'Pranav Jha', mobile: '+919800001103', guardianName: 'Ramesh Jha', courseInterest: 'JEE Advanced', stage: 'DEMO_SCHEDULED', batchId: jeeBatch.id },
      { studentName: 'Aarohi Mishra', mobile: '+919800001104', guardianName: 'Sunil Mishra', courseInterest: 'Class 10 Foundation', stage: 'CONVERTED', batchId: fndBatch.id },
      { studentName: 'Vikram Aditya', mobile: '+919800001105', guardianName: 'Deepak Singh', courseInterest: 'NEET UG', stage: 'LOST', batchId: neetBatch.id },
    ];
    await prisma.enquiry.createMany({ data: enquirySeeds });
  }

  // 12. Study Materials (5 sample PDFs across batches + 1 global)
  const existingMaterials = await prisma.studyMaterial.count();
  if (existingMaterials === 0) {
    const uploader = (await prisma.adminUser.findFirst({ where: { role: 'FACULTY' } }))
      ?? (await prisma.adminUser.findFirstOrThrow());

    const makeMinimalPdf = (label: string) =>
      Buffer.from(
        `%PDF-1.4\n1 0 obj<< /Type /Catalog /Pages 2 0 R >>endobj\n2 0 obj<< /Type /Pages /Kids [3 0 R] /Count 1 >>endobj\n3 0 obj<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R >>endobj\n4 0 obj<< /Length ${label.length + 34} >>stream\nBT /F1 14 Tf 72 720 Td (${label}) Tj ET\nendstream\nendobj\nxref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000202 00000 n \ntrailer<< /Size 5 /Root 1 0 R >>\nstartxref\n300\n%%EOF`,
        'utf8',
      );

    const materialSeeds = [
      { title: 'Electrostatics Formula Sheet', subject: 'Physics', topic: 'Gauss Law & Flux', batchId: jeeBatch.id, fileName: 'electrostatics-formula-sheet.pdf' },
      { title: 'Organic Reaction Mechanisms', subject: 'Chemistry', topic: 'SN1 & SN2 Pathways', batchId: jeeBatch.id, fileName: 'organic-reaction-mechanisms.pdf' },
      { title: 'Human Physiology Revision Notes', subject: 'Biology', topic: 'Neural Control', batchId: neetBatch.id, fileName: 'human-physiology-notes.pdf' },
      { title: 'Trigonometry Board Practice Set', subject: 'Mathematics', topic: 'Identities & Heights', batchId: fndBatch.id, fileName: 'trigonometry-practice-set.pdf' },
      { title: 'Academic Calendar & Exam Guidelines 2027', subject: 'General', topic: 'Institute Handbook', batchId: null, fileName: 'academic-guidelines-2027.pdf' },
    ];

    for (const m of materialSeeds) {
      const buf = makeMinimalPdf(m.title);
      const storageKey = `materials/seed-${m.fileName}`;
      await storageProvider.upload(storageKey, buf, 'application/pdf');
      await prisma.studyMaterial.create({
        data: {
          title: m.title,
          subject: m.subject,
          topic: m.topic,
          batchId: m.batchId,
          fileName: m.fileName,
          mimeType: 'application/pdf',
          fileSizeBytes: buf.length,
          storageKey,
          uploadedByAdminId: uploader.id,
        },
      });
    }
  }

  // 13. Recorded Lectures
  if ((await prisma.recordedLecture.count()) === 0) {
    await prisma.recordedLecture.createMany({
      data: [
        {
          batchId: jeeBatch.id,
          subject: 'Physics',
          topic: 'Gauss Law & Electric Flux',
          title: 'Lecture 12: Gauss Law Applications',
          videoProvider: 'YOUTUBE',
          videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          durationSeconds: 3600,
          isPublished: true,
        },
        {
          batchId: neetBatch.id,
          subject: 'Biology',
          topic: 'Neural Control',
          title: 'Lecture 08: Synaptic Transmission',
          videoProvider: 'YOUTUBE',
          videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          durationSeconds: 2700,
          isPublished: true,
        },
        {
          batchId: null,
          subject: 'General',
          topic: 'Exam Strategy',
          title: 'How to Avoid Negative Marking in Mock Tests',
          videoProvider: 'YOUTUBE',
          videoUrl: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
          durationSeconds: 1200,
          isPublished: true,
        },
      ],
    });
  }

  // 14. Assignments, Sample Leave Request & Sample Doubt Ticket
  if ((await prisma.assignment.count()) === 0) {
    const faculty = (await prisma.adminUser.findFirst({ where: { role: 'FACULTY' } }))
      ?? (await prisma.adminUser.findFirstOrThrow());
    await prisma.assignment.create({
      data: {
        batchId: jeeBatch.id,
        subject: 'Physics',
        title: 'Electrostatics DPP #4',
        description: 'Solve questions 1 to 25 and upload your handwritten solution PDF.',
        dueDate: istAt(addDays(today, 4), '23:59:59'),
        maxScore: 100,
        createdByAdminId: faculty.id,
      },
    });
  }

  if ((await prisma.leaveRequest.count()) === 0) {
    await prisma.leaveRequest.create({
      data: {
        studentId: aarav.id,
        fromDate: istAt(addDays(today, 3), '00:00:00'),
        toDate: istAt(addDays(today, 3), '23:59:59'),
        reason: 'Family function out of town',
        status: 'PENDING',
      },
    });
  }

  if ((await prisma.doubtTicket.count()) === 0) {
    await prisma.doubtTicket.create({
      data: {
        studentId: aarav.id,
        batchId: jeeBatch.id,
        subject: 'Physics',
        title: 'Doubt in Gauss Law Spherical Shell Problem',
        description: 'Why is the electric field zero inside a uniformly charged hollow sphere?',
        status: 'OPEN',
      },
    });
  }

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
