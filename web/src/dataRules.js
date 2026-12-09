export const TABLE_ORDER = [
  'student_groups',
  'teachers',
  'rooms',
  'courses',
  'study_plans',
  'teacher_courses',
  'course_rooms',
  'teacher_locks',
  'settings',
];

export const TABLE_LABELS = {
  student_groups: 'กลุ่มเรียน',
  teachers: 'ครู',
  rooms: 'ห้อง',
  courses: 'รายวิชา',
  study_plans: 'แผนการเรียน',
  teacher_courses: 'วิชาที่ครูสอนได้',
  course_rooms: 'ห้องที่วิชาใช้ได้',
  teacher_locks: 'การล็อกครู',
  settings: 'ตั้งค่า',
};

export const TABLE_FILTERS = {
  student_groups: [
    { key: 'dept', label: 'แผนก', type: 'distinct', column: 'สาขาวิชา' },
    { key: 'level', label: 'ระดับชั้น', type: 'level', column: 'ชั้นปี ปวช.' },
  ],
  teachers: [{ key: 'dept', label: 'แผนก', type: 'distinct', column: 'แผนกวิชา' }],
  rooms: [
    {
      key: 'roomkind', label: 'ลักษณะห้อง', type: 'room-kind', column: 'ประเภทห้อง', options: [
        { value: 'ทฤษฎี', values: ['ทั่วไป', 'ห้องเรียนทฤษฎี', 'ห้องทฤษฎี'] },
        { value: 'ปฏิบัติ', values: ['ห้องปฏิบัติการ', 'โรงฝึกงาน', 'ห้องคอมพิวเตอร์', 'ลานฝึก'] },
        { value: 'กิจกรรม', values: ['พื้นที่กิจกรรม', 'ลานกิจกรรม', 'สนามกิจกรรม', 'ห้องอเนกประสงค์'] },
        { value: 'อื่น ๆ' },
      ],
    },
    { key: 'roomtype', label: 'ประเภทห้อง', type: 'distinct', column: 'ประเภทห้อง' },
  ],
  courses: [
    { key: 'category', label: 'หมวดวิชา', type: 'distinct', column: 'หมวดวิชา' },
    {
      key: 'coursekind', label: 'ลักษณะวิชา', type: 'course-kind',
      theoryColumn: 'ทฤษฎี (ชม./สัปดาห์)', practiceColumn: 'ปฏิบัติ (ชม./สัปดาห์)',
      options: ['มีทฤษฎี', 'มีปฏิบัติ', 'ทฤษฎีอย่างเดียว', 'ปฏิบัติอย่างเดียว'],
    },
  ],
};

export function filterEntries(entries, groupRows, { dept = '', level = '' } = {}) {
  const groups = new Map((groupRows || []).map((row) => [String(row?.['รหัสกลุ่มเรียน'] ?? ''), row]));
  const departments = new Set([...groups.values()].map((row) => String(row?.['สาขาวิชา'] ?? '').trim()));
  const levels = new Set([...groups.values()].map((row) => String(row?.['ชั้นปี ปวช.'] ?? '').trim()));
  const selectedDept = departments.has(dept) ? dept : '';
  const selectedLevel = levels.has(level) ? level : '';
  if (!selectedDept && !selectedLevel) return entries || [];
  return (entries || []).filter((entry) => {
    const group = groups.get(String(entry?.group_id ?? ''));
    return group && (!selectedDept || String(group['สาขาวิชา'] ?? '').trim() === selectedDept) &&
      (!selectedLevel || String(group['ชั้นปี ปวช.'] ?? '').trim() === selectedLevel);
  });
}

export function tableLabel(table, schema) {
  return schema?.[table]?.label || TABLE_LABELS[table] || table;
}

export function refForColumn(tableSchema, colName) {
  return (tableSchema?.refs || []).find((r) => r.column === colName) || null;
}

export function normalizeRow(row, columns = []) {
  const out = {};
  for (const col of columns) {
    out[col.name] = String(row?.[col.name] ?? '').trim();
  }
  for (const [k, v] of Object.entries(row || {})) {
    if (!(k in out)) out[k] = String(v ?? '').trim();
  }
  return out;
}

// Validates required fields, int/enum types, and unique composite key before sending PUT.
export function validateRow(row, tableSchema, existingRows = [], editIndex = -1) {
  const fieldErrors = {};
  const columns = tableSchema?.columns || [];

  for (const col of columns) {
    const val = String(row?.[col.name] ?? '').trim();
    const isSelect = Boolean(refForColumn(tableSchema, col.name));
    if (col.required && !val) {
      fieldErrors[col.name] = isSelect
        ? `กรุณาเลือก "${col.name}"`
        : `กรุณากรอก "${col.name}" ให้ครบ`;
      continue;
    }
    if (!val) continue;
    if (col.type === 'int' && !/^\d+$/.test(val)) {
      fieldErrors[col.name] = `กรุณากรอก "${col.name}" เป็นตัวเลขจำนวนเต็ม`;
    }
  }

  const keyCols = tableSchema?.key || [];
  if (keyCols.length) {
    const requiredSet = new Set(columns.filter((c) => c.required).map((c) => c.name));
    const parts = keyCols.map((k) => String(row?.[k] ?? '').trim());
    const hasRequiredKeys =
      parts.some((p) => p !== '') &&
      keyCols.every((k, i) => parts[i] !== '' || !requiredSet.has(k));
    if (hasRequiredKeys) {
      const dupIdx = existingRows.findIndex((r, idx) => {
        if (idx === editIndex) return false;
        return keyCols.every((k, i) => String(r?.[k] ?? '').trim() === parts[i]);
      });
      if (dupIdx !== -1) {
        const msg = `ข้อมูล "${parts.filter(Boolean).join(' / ')}" ซ้ำกับแถวที่ ${dupIdx + 2} กรุณาเปลี่ยนไม่ให้ซ้ำ`;
        const firstKey = keyCols[0];
        if (!fieldErrors[firstKey]) fieldErrors[firstKey] = msg;
      }
    }
  }

  return { ok: Object.keys(fieldErrors).length === 0, fieldErrors };
}

// Finds rows in other tables that reference `targetRow` via schema `refs`.
// When the referenced column allows duplicates (e.g. study_plans.แผ่นงานแผนการเรียน),
// only block if deleting this row removes the last copy of that value.
export function findReferences(targetTable, targetRow, schema = {}, allTables = {}, targetIndex = -1) {
  const hits = [];
  const targetRows = allTables?.[targetTable] || [];
  for (const table of TABLE_ORDER) {
    if (table === targetTable) continue;
    const refs = (schema?.[table]?.refs || []).filter((r) => r.table === targetTable);
    if (!refs.length) continue;
    const rows = allTables?.[table] || [];
    const matchedRows = new Set();
    for (const ref of refs) {
      const targetVal = String(targetRow?.[ref.to] ?? '').trim();
      if (!targetVal) continue;
      const otherExists = targetIndex >= 0
        ? targetRows.some((r, idx) => idx !== targetIndex && String(r?.[ref.to] ?? '').trim() === targetVal)
        : targetRows.filter((r) => String(r?.[ref.to] ?? '').trim() === targetVal).length > 1;
      if (otherExists) continue;
      rows.forEach((r, idx) => {
        if (String(r?.[ref.column] ?? '').trim() === targetVal) {
          matchedRows.add(idx + 2);
        }
      });
    }
    if (matchedRows.size) {
      hits.push({
        table,
        label: tableLabel(table, schema),
        rows: [...matchedRows].sort((a, b) => a - b),
      });
    }
  }
  return hits;
}

// Builds dropdown options ("code — name") for a column referencing another table.
export function refOptions(ref, allTables = {}, schema = {}) {
  const targetRows = allTables?.[ref.table] || [];
  const targetCols = schema?.[ref.table]?.columns || [];
  // Non-unique targets (e.g. study_plans.แผ่นงานแผนการเรียน) group many rows, so don't append one row's extra column.
  const nameCol = ref.unique === false
    ? ''
    : targetCols.find((c) => c.name !== ref.to && /(ชื่อ|รายวิชา|สาขา)/.test(c.name))?.name ||
      targetCols.find((c) => c.name !== ref.to && c.type === 'text')?.name ||
      '';

  const seen = new Set();
  const options = [];
  for (const r of targetRows) {
    const value = String(r?.[ref.to] ?? '').trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    const extra = nameCol ? String(r?.[nameCol] ?? '').trim() : '';
    const name = extra && extra !== value ? extra : '';
    options.push({ value, name, label: name ? `${value} — ${name}` : value });
  }
  return { options, targetLabel: tableLabel(ref.table, schema) };
}

// For each column that points at another table: Map(code -> name), so the table can show names instead of codes.
export function refNames(tableSchema, allTables = {}, schema = {}) {
  const out = {};
  for (const ref of tableSchema?.refs || []) {
    const names = new Map();
    for (const { value, name } of refOptions(ref, allTables, schema).options) {
      if (name) names.set(value, name);
    }
    if (names.size) out[ref.column] = names;
  }
  return out;
}

export function rowSummary(row, tableSchema) {
  const cols = tableSchema?.key?.length ? tableSchema.key : (tableSchema?.columns || []).slice(0, 2).map((c) => c.name);
  const parts = cols.map((k) => String(row?.[k] ?? '').trim()).filter(Boolean);
  return parts.join(' / ') || 'แถวนี้';
}
