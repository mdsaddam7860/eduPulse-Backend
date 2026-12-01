import { prisma } from '../config/prisma.js';
import { addDaysIst, formatIstDate } from '../utils/time.js';

export interface StreakStats {
  current: number;
  longest: number;
  todayCompleted: boolean;
  weeklyGoalPct: number;
}

export async function computeFocusStreak(studentId: string, weeklyGoalMinutes = 600): Promise<StreakStats> {
  const sessions = await prisma.focusSession.findMany({
    where: { studentId },
    select: { streakDate: true, focusMinutes: true, countedTowardStreak: true, completedAt: true },
    orderBy: { completedAt: 'asc' },
  });

  const qualifiedDatesSet = new Set<string>();
  for (const s of sessions) {
    if (s.countedTowardStreak && s.focusMinutes >= 25) {
      qualifiedDatesSet.add(s.streakDate);
    }
  }

  const todayStr = formatIstDate(new Date());
  const todayCompleted = qualifiedDatesSet.has(todayStr);

  // Current streak: count backwards from today (if completed today) or yesterday (grace if today not done yet)
  let current = 0;
  let cursor = todayCompleted ? todayStr : addDaysIst(todayStr, -1);
  while (qualifiedDatesSet.has(cursor)) {
    current += 1;
    cursor = addDaysIst(cursor, -1);
  }

  // Longest streak across all qualified dates
  const sortedDates = Array.from(qualifiedDatesSet).sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const d of sortedDates) {
    if (prev && addDaysIst(prev, 1) === d) {
      run += 1;
    } else {
      run = 1;
    }
    if (run > longest) longest = run;
    prev = d;
  }

  // Weekly goal % (Mon-Sun IST)
  const now = new Date();
  const ist = new Date(now.getTime() + 330 * 60 * 1000);
  const dow = ist.getUTCDay();
  const diffToMon = dow === 0 ? -6 : 1 - dow;
  const monDate = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate() + diffToMon));
  const monStr = monDate.toISOString().slice(0, 10);
  const sunStr = addDaysIst(monStr, 6);

  let weekMinutes = 0;
  for (const s of sessions) {
    if (s.streakDate >= monStr && s.streakDate <= sunStr) {
      weekMinutes += s.focusMinutes;
    }
  }
  const weeklyGoalPct = Math.min(100, Math.round((weekMinutes / Math.max(1, weeklyGoalMinutes)) * 100));

  return { current, longest, todayCompleted, weeklyGoalPct };
}

export async function evaluateBadgesForStudent(studentId: string): Promise<void> {
  const [defs, existing, streak, focusCount, results] = await Promise.all([
    prisma.badgeDefinition.findMany(),
    prisma.studentBadge.findMany({ where: { studentId }, select: { badgeId: true } }),
    computeFocusStreak(studentId),
    prisma.focusSession.count({ where: { studentId } }),
    prisma.examResult.findMany({
      where: { studentId, exam: { isPublished: true } },
      include: { exam: { select: { title: true, subject: true, date: true } } },
      orderBy: { exam: { date: 'asc' } },
    }),
  ]);

  const unlockedSet = new Set(existing.map((e) => e.badgeId));
  const toUnlock: string[] = [];

  for (const def of defs) {
    if (unlockedSet.has(def.id)) continue;

    let qualified = false;
    switch (def.ruleType) {
      case 'PHYSICS_ACE': {
        qualified = results.some(
          (r) =>
            r.percentage >= 85 &&
            (r.exam.subject.toLowerCase().includes('physics') ||
              r.exam.title.toLowerCase().includes('physics')),
        );
        break;
      }
      case 'STREAK_7': {
        qualified = streak.current >= 7 || streak.longest >= 7;
        break;
      }
      case 'TOP_5_PCT': {
        qualified = results.some(
          (r) => r.batchRank !== null && r.batchSize !== null && r.batchSize > 0 && r.batchRank / r.batchSize <= 0.05,
        );
        break;
      }
      case 'EARLY_BIRD': {
        qualified = focusCount >= 5;
        break;
      }
      case 'RISING_STAR': {
        for (let i = 1; i < results.length; i += 1) {
          const prev = results[i - 1]!;
          const curr = results[i]!;
          if (curr.percentage - prev.percentage >= 10) {
            qualified = true;
            break;
          }
        }
        break;
      }
      default:
        break;
    }

    if (qualified) toUnlock.push(def.id);
  }

  if (toUnlock.length > 0) {
    await prisma.studentBadge.createMany({
      data: toUnlock.map((badgeId) => ({ studentId, badgeId })),
      skipDuplicates: true,
    });
  }
}
