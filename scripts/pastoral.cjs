const assert=require('node:assert/strict');const {randomBytes,createHash}=require('node:crypto');
require('dotenv').config({path:'apps/api/.env',quiet:true});const {PrismaClient}=require('@prisma/client');const {PrismaPg}=require('@prisma/adapter-pg');const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
const tag='CARE-'+randomBytes(5).toString('hex').toUpperCase(),users=[],items=[];let student;
async function actor(role){const u=await db.user.create({data:{name:tag,role,passwordHash:'test-only'}});users.push(u.id);const token=randomBytes(32).toString('hex');await db.session.create({data:{userId:u.id,tokenHash:createHash('sha256').update(token).digest('hex'),expiresAt:new Date(Date.now()+300000)}});return {...u,cookie:'edunis_session='+token};}
async function request(path,u,body){return fetch('http://127.0.0.1:3001/api/pastoral'+path,{method:body?'POST':'GET',headers:{Cookie:u?.cookie||'',Origin:'http://localhost:5173','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{})});}
async function call(path,u,body,status=body?201:200){const r=await request(path,u,body);assert.equal(r.status,status,await r.clone().text());return r.json();}
(async()=>{try{
 const admin=await actor('ADMIN'),teacher=await actor('TEACHER'),other=await actor('TEACHER'),parent=await actor('PARENT');
 student=await db.student.create({data:{code:tag,fullName:'Sinov o‘quvchi'}});
 await call('?kind=CASE',null,undefined,401);await call('?kind=CASE',parent,undefined,403);await call('/owners',teacher,undefined,403);
 const body={kind:'CASE',title:'Sinov suhbat',description:'Faqat sinov uchun maxfiy tafsilot',evidenceType:'UNVERIFIED',ownerId:teacher.id,studentCode:tag,startsOn:'2026-12-04',dueOn:'2026-12-10'};
 await call('',teacher,body,403);await call('',admin,{...body,dueOn:'2026-02-30'},400);await call('',admin,{...body,dueOn:'2026-12-03'},400);await call('',admin,{...body,ownerId:parent.id},400);await call('',admin,{...body,studentCode:'UNKNOWN'},400);
 const item=await call('',admin,body);items.push(item.id);
 for(const kind of ['EVENT','TASK']){const r=await call('',admin,{...body,kind,title:kind+' sinov',studentCode:undefined,evidenceType:undefined});items.push(r.id);}
 assert.equal((await call('?kind=CASE',teacher)).total,1);assert.equal((await call('?kind=CASE',other)).total,0);
 await call('/'+item.id,other,undefined,404);await call('/'+item.id,parent,undefined,403);const detail=await call('/'+item.id,teacher);assert.equal(detail.description,body.description);assert.equal(detail.logs.length,1);assert.equal(detail.evidenceType,'UNVERIFIED');
 const list=await call('?kind=CASE',teacher);assert.ok(!('description' in list.items[0]));assert.ok(!JSON.stringify(detail).includes('passwordHash'));
 await call('/'+item.id+'/update',other,{revision:1,status:'DONE',note:'Begona xodim'},404);
 await call('/'+item.id+'/update',teacher,{revision:1,status:'OPEN',note:'Muddat tuzatish',dueOn:'2026-12-12'},403);
 const race=await Promise.all(['IN_PROGRESS','DONE'].map(status=>request('/'+item.id+'/update',teacher,{revision:1,status,note:'Natija tekshirildi'})));assert.deepEqual(race.map(r=>r.status).sort(),[201,409]);
 let current=await call('/'+item.id,admin);assert.equal(current.revision,2);assert.equal(current.logs.length,2);
 await call('/'+item.id+'/update',admin,{revision:2,status:'OPEN',note:'Mas’ul qayta belgilandi',ownerId:other.id,dueOn:'2026-12-15'});
 await call('/'+item.id,teacher,undefined,404);assert.equal((await call('?kind=CASE',teacher)).total,0);current=await call('/'+item.id,other);assert.equal(current.dueOn.slice(0,10),'2026-12-15');
 await call('/'+item.id+'/update',other,{revision:3,status:'CANCELLED',note:'Bekor qilish'},403);
 await call('/'+item.id+'/update',other,{revision:3,status:'DONE',note:'Suhbat yakunlandi'});
 await call('/'+item.id+'/update',other,{revision:4,status:'OPEN',note:'Qayta ochish'},403);
 await call('/'+item.id+'/update',admin,{revision:4,status:'CANCELLED',note:'Admin bekor qildi'});
 assert.equal((await call('?kind=CASE&status=CANCELLED',admin)).items.some(i=>i.id===item.id),true);
 await call('?kind=CASE&page=0',admin,undefined,400);assert.equal((await call('?kind=CASE&page=999999',teacher)).items.length,0);
 console.log('PASS: pastoral kinds, dates, owner validation, role/record privacy, private history, revision race, reassignment revocation, status lifecycle and pagination');
 if(process.env.EDUNIS_UI==='1'){await db.user.update({where:{id:admin.id},data:{email:'pastoral-ui@example.invalid',passwordHash:await require('../apps/api/dist/password').hash('Local-pastoral-check')}});console.log('UI fixture ready: pastoral-ui@example.invalid / Local-pastoral-check; Enter to clean');await new Promise(resolve=>process.stdin.once('data',resolve));}
 }finally{await db.pastoralLog.deleteMany({where:{itemId:{in:items}}});await db.pastoralItem.deleteMany({where:{id:{in:items}}});if(student)await db.student.delete({where:{id:student.id}});await db.user.deleteMany({where:{id:{in:users}}});await db.$disconnect();}
})().catch(e=>{console.error(e);process.exitCode=1;});
