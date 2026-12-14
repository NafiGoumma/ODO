// Akademik birim sözlüğü: veritabanında kod, arayüzde Türkçe etiket tutulur.

const UNIT_TYPES = {
  university: 'Üniversite',
  faculty: 'Fakülte',
  institute: 'Enstitü',
  school: 'Yüksekokul',
  vocational_school: 'Meslek Yüksekokulu',
  conservatory: 'Konservatuvar',
  research_center: 'Araştırma ve Uygulama Merkezi',
  rectorate_department: 'Rektörlüğe Bağlı Bölüm',
  department: 'Bölüm',
  discipline: 'Anabilim Dalı',
  program: 'Program',
};

// Öğrenci kaydı bulunabilen birinci düzey birimler (Faculty kaydı yalnızca bunlar için oluşturulur)
const STUDENT_TOP = ['faculty', 'institute', 'school', 'vocational_school', 'conservatory'];
// Birinci düzey (üniversitenin hemen altı) akademik birim türleri
const TOP_LEVEL = [...STUDENT_TOP, 'rectorate_department', 'research_center'];

// Hangi tür hangi türlerin altında olabilir
const UNIT_CHILDREN = ['department', 'discipline', 'program'];
const ALLOWED_CHILDREN = {
  university: TOP_LEVEL,
  faculty: UNIT_CHILDREN,
  institute: UNIT_CHILDREN,
  school: UNIT_CHILDREN,
  vocational_school: UNIT_CHILDREN,
  conservatory: UNIT_CHILDREN,
  research_center: [],
  rectorate_department: [],
  department: ['discipline', 'program'],
  discipline: ['program'],
  program: [],
};

const DEGREE_LEVELS = { associate: 'Ön lisans', bachelor: 'Lisans', master: 'Yüksek lisans', doctorate: 'Doktora' };

const LEADER_ROLES = {
  dean: 'Dekan',
  deputy_dean: 'Dekan Yardımcısı',
  director: 'Müdür',
  department_head: 'Bölüm Başkanı',
  program_coordinator: 'Program Koordinatörü',
};

// Birim türüne göre atanabilecek yönetici görevleri (her birimin dekanı olmaz)
const LEADER_ROLES_BY_TYPE = {
  university: [],
  faculty: ['dean', 'deputy_dean'],
  institute: ['director'],
  school: ['director'],
  vocational_school: ['director'],
  conservatory: ['director'],
  research_center: ['director'],
  rectorate_department: ['department_head'],
  department: ['department_head'],
  discipline: ['department_head'],
  program: ['program_coordinator'],
};

module.exports = { UNIT_TYPES, STUDENT_TOP, TOP_LEVEL, ALLOWED_CHILDREN, DEGREE_LEVELS, LEADER_ROLES, LEADER_ROLES_BY_TYPE };
