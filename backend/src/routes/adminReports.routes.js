// /api/admin/reports — "Raporlar" (beş Excel raporu). Oturum ve yönetici rolü admin.routes.js'te denetlenir.
const router = require('express').Router();
const { z, validate, objectId } = require('../validation');
const asyncHandler = require('../utils/asyncHandler');
const service = require('../services/adminReportsService');
const operations = require('../services/operationService');
const { audit } = require('../services/auditService');

const day = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'geçersiz tarih');
const year = z.string().regex(/^\d{4}-\d{4}$/, 'geçersiz akademik yıl').refine((v) => Number(v.slice(5)) === Number(v.slice(0, 4)) + 1, 'geçersiz akademik yıl');
const classYear = z.coerce.number().int().min(1).max(8);
const FILTERS = {
  students: z.object({ department: objectId.optional(), classYear: classYear.optional(), advisor: objectId.optional() }).strict(),
  advisor: z.object({ advisor: z.string({ required_error: 'Danışman seçin' }).regex(/^[a-f0-9]{24}$/i, 'Danışman seçin'), department: objectId.optional(), year: year.optional() }).strict(),
  forms: z.object({ department: objectId.optional(), classYear: classYear.optional(), advisor: objectId.optional(), form: z.enum(['complete', 'incomplete']).optional() }).strict(),
  meetings: z.object({ advisor: objectId.optional(), from: day.optional(), to: day.optional(), status: z.enum(Object.keys(service.MEETING_STATUS)).optional() }).strict(),
  year: z.object({ year: year.optional(), department: objectId.optional() }).strict(),
};

router.get('/options', asyncHandler(async (req, res) => res.json(await service.options(req.user))));

for (const [key, schema] of Object.entries(FILTERS)) {
  router.post(`/${key}.xlsx`, validate(schema), asyncHandler(async (req, res) => {
    const report = await service.build(req.user, key, req.valid.body);
    // Kayıt: rapor adı, kayıt sayısı, süzgeçler ve zaman; öğrenci verisinin kopyası saklanmaz
    await operations.recordExport(req.user, { name: report.name, rows: report.count, filters: report.filters });
    await audit(req, 'export.report', 'Report', undefined, { format: 'xlsx', rows: report.count, kind: report.name });
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${report.file}"`,
      'Content-Length': report.data.length, 'Cache-Control': 'no-store', 'X-Row-Count': report.count,
    });
    res.end(report.data);
  }));
}

module.exports = router;
