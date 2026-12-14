// ÖRNEK Bilgi Formu verisi: eski profil bilgilerinden türetilir; olmayan bilgiler (doğum yeri, tarih, cinsiyet…)
// öğrenci numarasına bağlı sabit örnek değerlerdir. Yalnızca formu olmayan profillere yazar.
// Eski doluluğu %100 olan profillerin formu "gönderilmiş", diğerlerininki taslak olur.
const mongoose = require('mongoose');
const User = require('../models/User');
const StudentProfile = require('../models/StudentProfile');
const F = require('../dictionary/infoForm');
const { INCOME_BANDS } = require('../config/scholarship');
const { completion } = require('../dictionary/profile');

const T = mongoose.trusted;
const pick = (studentNo, n) => Number(String(studentNo || '0').slice(-3)) % n;
const EDUCATION = { none: 'none', literate: 'primary', primary: 'primary', secondary: 'secondary', high_school: 'high_school', associate: 'associate', bachelor: 'bachelor', graduate: 'master', unknown: 'high_school' };
const HOUSING = { family_home: 'family_home', owned: 'family_home', rented: 'rented', with_friends: 'rented', other: 'other' };
const CITIES = ['Konya', 'Ankara', 'Karaman', 'Aksaray', 'Antalya', 'Kayseri', 'Niğde', 'İstanbul'];

function build(u, p) {
  const pi = p.parentInfo || {};
  const s = p.scholarship || {};
  const no = u.studentNo;
  // Ebeveyn alanları ayrıca temizlenmez; bütün form en sonda F.clean ile temizlenir
  // Basılı formun bütün kutuları için örnek (uydurma) değerler
function completeParent(x, n) {
  if (!x) return x;
  if (x.alive === false) return { ...x, deathYear: x.deathYear ?? 2015 + (n % 8) };
  return { ...x, phone: x.phone || `0555 000 ${String(10 + (n % 80)).padStart(2, '0')} 00`, occupation: x.occupation || 'Emekli', workplace: x.workplace || (x.occupation && !/ev/i.test(x.occupation) ? 'Örnek İş Yeri' : 'Çalışmıyor'), insured: x.insured ?? n % 5 !== 0, income: x.income ?? 12000 + (n % 6) * 3000, disability: x.disability || 'none' };
}

const parent = (name, employment, education, job, phone) => ({
    name: name || 'Örnek Veli', alive: employment !== 'deceased', education: EDUCATION[education] || 'high_school',
    occupation: job, disability: employment === 'deceased' ? undefined : 'none', phone,
  });
  const total = p.family?.siblings ?? pick(no, 4);
  const university = Math.min(total, s.universitySiblings ?? 0);
  const highSchool = Math.min(total - university, s.schoolSiblings ?? 0);
  const student = p.housingType === 'dormitory' ? (s.dormType === 'private' ? 'private_dorm' : 'kyk') : HOUSING[p.housingType] || 'family_home';
  const income = pi.familyIncome ?? 15000 + pick(no, 5) * 9000;
  const band = INCOME_BANDS.find((b) => income >= b.min && (b.max === undefined || income < b.max)) || INCOME_BANDS[0];
  const scholarship = s.incomeStatus === 'kyk_loan' || s.incomeStatus === 'grant' || p.economic?.otherSupport?.has === true;
  const works = Boolean(p.workingStatus) || ['part_time', 'full_time'].includes(s.incomeStatus);
  const bothAlive = pi.fatherEmployment !== 'deceased' && pi.motherEmployment !== 'deceased';
  const year = 2026 - 18 - (u.classYear || 1);
  return F.clean({
    personal: {
      birthPlace: CITIES[pick(no, CITIES.length)], birthDate: new Date(`${year}-${String(1 + pick(no, 12)).padStart(2, '0')}-${String(1 + pick(no, 28)).padStart(2, '0')}T12:00:00Z`),
      gender: u.gender || (pick(no, 2) ? 'male' : 'female'), educationType: u.educationType || 'normal',
      phone: p.phone || '0555 000 00 00', email: u.email, address: p.address || 'Selçuklu, Konya', health: false, disability: 'none',
      bloodType: ['a_pos', 'a_neg', 'b_pos', 'ab_pos', 'o_pos', 'o_neg', 'unknown'][pick(no, 7)],
      // Uydurma numara (gerçek bir kimlik numarası değildir)
      tcNo: `1000000${String(1000 + pick(no, 8999))}`, previousSchool: ['Selçuklu Anadolu Lisesi', 'Meram Fen Lisesi', 'Karatay Mesleki ve Teknik Anadolu Lisesi'][pick(no, 3)],
    },
    family: {
      mother: completeParent(parent(pi.motherName, pi.motherEmployment, pi.motherEducation, pi.motherJob, pi.motherPhone), pick(no, 97)),
      father: completeParent(parent(pi.fatherName, pi.fatherEmployment, pi.fatherEducation, pi.fatherJob, pi.fatherPhone), pick(no, 89) + 1),
      address: 'Örnek Mah. Deneme Sok. No: 5 Selçuklu / Konya', homePhone: '0332 000 00 00', assets: [['none'], ['car'], ['none'], ['car', 'shop']][pick(no, 4)],
      together: bothAlive ? s.familyStatus !== 'divorced' : undefined,
      separation: bothAlive && s.familyStatus === 'divorced' ? 'divorced' : undefined,
      city: pick(no, 4) === 0 ? CITIES[pick(no + 3, CITIES.length)] : 'Konya',
      siblings: { total, university, universityOutside: university > 1 ? 1 : 0, highSchool, primary: 0 },
      supported: p.family?.size ?? total + 3,
    },
    housing: {
      student, studentCost: F.PAYS_RENT.includes(student) ? 3000 + pick(no, 5) * 1000 : undefined,
      family: p.familyHouseStatus || 'owned', familyRent: p.familyHouseStatus === 'rented' ? 7000 + pick(no, 4) * 1000 : undefined,
    },
    financial: {
      incomeBand: band.code, earners: income > 35000 ? 2 : 1, familySupports: works ? 'partly' : 'yes', expenses: p.economic?.monthlyExpenses ?? 6000,
      works, workType: works ? (s.incomeStatus === 'full_time' ? 'full_time' : 'part_time') : undefined, studentIncome: works ? 9000 : undefined,
      hasScholarship: scholarship, institution: scholarship ? (s.incomeStatus === 'grant' ? 'foundation' : 'kyk') : undefined,
      scholarshipType: scholarship ? (s.incomeStatus === 'grant' ? 'grant' : 'loan') : undefined, scholarshipAmount: scholarship ? 3500 : undefined,
    },
    social: { careDependent: pick(no, 9) === 4, disabledMember: false, chronicIllness: pick(no, 7) === 2 },
    special: { stateCare: s.familyStatus === 'state_care', martyrVeteran: false, disaster: false },
  });
}

async function addDemoInfoForms({ apply = true } = {}) {
  const out = { submitted: 0, draft: 0 };
  const users = await User.find({ role: 'ogrenci' }).select('studentNo classYear educationType gender email').lean();
  const byId = new Map(users.map((u) => [String(u._id), u]));
  const profiles = await StudentProfile.find({ student: T({ $in: users.map((u) => u._id) }), form: null });
  for (const profile of profiles) {
    const u = byId.get(String(profile.student));
    const legacy = profile.toObject();
    const done = completion(legacy) === 100;
    const form = build(u, legacy);
    if (!done) {
      // Taslak: son üç bölüm henüz doldurulmamış
      delete form.financial;
      delete form.social;
      delete form.special;
    }
    out[done ? 'submitted' : 'draft']++;
    if (!apply) continue;
    const now = new Date();
    // Örnek veri: eski alanlar olduğu gibi bırakılır (formdan türetme yalnızca öğrencinin kaydında yapılır)
    await StudentProfile.updateOne({ _id: profile._id }, { $set: { form: { ...form, savedAt: now, ...(done ? { declaredAt: now, submittedAt: now } : {}) } } }, { timestamps: false, runValidators: true });
  }
  return out;
}

module.exports = { addDemoInfoForms, build };
