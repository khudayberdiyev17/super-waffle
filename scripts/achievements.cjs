const assert = require('node:assert/strict');
const { randomBytes, createHash } = require('node:crypto');
require('dotenv').config({ path: 'apps/api/.env', quiet: true });
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const connectionString = process.env.POSTGRES_PASSWORD
  ? `postgresql://edunis:${encodeURIComponent(process.env.POSTGRES_PASSWORD)}@127.0.0.1:5432/edunis`
  : process.env.DATABASE_URL;
const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const tag = 'AWARD-' + randomBytes(5).toString('hex').toUpperCase();
const users = [], students = []; let year, subject;
async function actor(role, approved = true) {
  const u = await db.user.create({ data: { name: tag, role, reviewStatus: approved ? 'APPROVED' : 'PENDING', passwordHash: 'test-only' } }); users.push(u.id);
  const token = randomBytes(32).toString('hex');
  await db.session.create({ data: { userId: u.id, tokenHash: createHash('sha256').update(token).digest('hex'), expiresAt: new Date(Date.now() + 300000) } });
  return { ...u, cookie: 'edunis_session=' + token };
}
async function call(path, u, body, status = body ? 201 : 200) {
  const r = await fetch((process.env.TEST_API || 'http://127.0.0.1:3001') + '/api/achievements' + path, { method: body ? 'POST' : 'GET', headers: { Cookie: u?.cookie || '', Origin: 'http://localhost:5173', 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal(r.status, status, await r.clone().text()); return r.json();
}
(async () => { try {
  const admin = await actor('ADMIN'), teacher = await actor('TEACHER'), other = await actor('TEACHER'), parent = await actor('PARENT'), pending = await actor('PARENT', false), finance = await actor('FINANCE');
  for (let i = 0; i < 2; i++) students.push(await db.student.create({ data: { code: tag + i, fullName: tag + i } }));
  year = await db.academicYear.create({ data: { name: tag, startsOn: new Date('2026-09-01'), endsOn: new Date('2027-06-01') } });
  const schoolClass = await db.schoolClass.create({ data: { name: tag, grade: 5, yearId: year.id } });
  subject = await db.subject.create({ data: { name: tag } });
  await db.teachingAssignment.create({ data: { teacherId: teacher.id, classId: schoolClass.id, subjectId: subject.id } });
  await db.enrollment.createMany({ data: students.map(s => ({ studentId: s.id, classId: schoolClass.id, yearId: year.id, startsOn: year.startsOn, endsOn: year.endsOn })) });
  for (const u of [parent, pending]) await db.studentLink.create({ data: { userId: u.id, studentId: students[0].id, kind: 'PARENT' } });
  const body = { title: tag, description: 'Jamoaviy olimpiada yutug‘i', category: 'Fan', organizer: 'Maktab', award: '1-o‘rin', achievedOn: '2026-12-01', certificateNumber: 'TEST-1', certificateUrl: 'https://example.com/certificate', studentCodes: students.map(s => s.code) };
  await call('', null, undefined, 401); await call('', finance, undefined, 403); await call('', pending, undefined, 403);
  await call('', parent, body, 403); await call('', other, body, 403);
  await call('', teacher, { ...body, studentCodes: [students[0].code, students[0].code] }, 400);
  await call('', teacher, { ...body, studentCodes: [tag + 'UNKNOWN'] }, 400);
  await call('', teacher, { ...body, certificateUrl: 'javascript:alert(1)' }, 400);
  await call('', teacher, { ...body, achievedOn: '2099-01-01' }, 400);
  const item = await call('', teacher, body);
  assert.equal(item.status, 'PENDING');
  assert.equal((await call('', parent)).items.length, 0);
  assert.equal((await call('', other)).items.some(i => i.id === item.id), false);
  await call('/' + item.id + '/history', other, undefined, 404);
  await call('/' + item.id + '/review', teacher, { revision: 1, status: 'APPROVED', note: 'Tasdiq sinovi' }, 403);
  await call('/' + item.id + '/review', admin, { revision: 1, status: 'APPROVED', note: 'Tekshirildi' });
  await call('/' + item.id + '/review', admin, { revision: 1, status: 'REJECTED', note: 'Eskirgan so‘rov' }, 409);
  const portfolio = await call('', parent);
  assert.equal(portfolio.items.length, 1); assert.equal(portfolio.items[0].members.length, 1);
  assert.equal(portfolio.items[0].members[0].student.id, students[0].id);
  assert.equal(JSON.stringify(portfolio).includes(students[1].fullName), false);
  await call('/' + item.id + '/history', parent, undefined, 403);
  await db.studentLink.deleteMany({ where: { userId: parent.id } });
  assert.equal((await call('', parent)).items.length, 0);
  await db.studentLink.create({ data: { userId: parent.id, studentId: students[0].id, kind: 'PARENT' } });
  await call('/' + item.id + '/review', admin, { revision: 2, status: 'REVOKED', note: 'Hujjat bekor qilindi' });
  assert.equal((await call('', parent)).items.length, 0);
  await call('/' + item.id + '/review', admin, { revision: 3, status: 'APPROVED', note: 'Noto‘g‘ri o‘tish' }, 400);
  await call('/' + item.id + '/review', admin, { revision: 3, status: 'PENDING', note: 'Qayta tekshirish' });
  await call('/' + item.id + '/review', admin, { revision: 4, status: 'REJECTED', note: 'Dalil yetarli emas' });
  assert.equal((await call('/' + item.id + '/history', teacher)).length, 5);
  await call('?page=0', admin, undefined, 400); await call('?status=INVALID', admin, undefined, 400);
  console.log('PASS: creation, team membership, teacher scope, approval/revocation, stale revisions, private portfolio, unlink, history and input validation');
} finally {
  const where = { createdById: { in: users } };
  const items = await db.achievement.findMany({ where, select: { id: true } });
  await db.academicAudit.deleteMany({ where: { actorId: { in: users } } });
  await db.achievementMember.deleteMany({ where: { achievementId: { in: items.map(i => i.id) } } });
  await db.achievement.deleteMany({ where });
  await db.studentLink.deleteMany({ where: { userId: { in: users } } });
  if (year) { await db.teachingAssignment.deleteMany({ where: { schoolClass: { yearId: year.id } } }); await db.enrollment.deleteMany({ where: { yearId: year.id } }); await db.schoolClass.deleteMany({ where: { yearId: year.id } }); await db.academicYear.delete({ where: { id: year.id } }); }
  if (subject) await db.subject.delete({ where: { id: subject.id } });
  await db.student.deleteMany({ where: { id: { in: students.map(s => s.id) } } });
  await db.user.deleteMany({ where: { id: { in: users } } }); await db.$disconnect();
} })().catch(e => { console.error(e); process.exitCode = 1; });
