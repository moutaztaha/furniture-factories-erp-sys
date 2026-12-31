import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface ImportResult {
  imported: number;
  updated: number;
  skipped: number;
  errors: Array<{ row: number; reason: string }>;
}

interface ParsedRow {
  enrollNo: string;
  name: string;
  date: string;
  checkIn: string;
  checkOut: string;
}

/**
 * Attendance Import Service — ZKTeco BioTime format
 *
 * Supports:
 * - Daily summary CSV: Enroll No, Name, Date, Check In Time, Check Out Time
 * - Raw punch CSV: Enroll No, Name, Date, Time, Status (IN/OUT)
 *
 * Matches Employee.employeeCode to Enroll No.
 */
@Injectable()
export class AttendanceImportService {
  constructor(private prisma: PrismaService) {}

  async importFromCsv(tenantId: string, fileContent: string, format: string = 'zkteco-biotime'): Promise<ImportResult> {
    const result: ImportResult = { imported: 0, updated: 0, skipped: 0, errors: [] };

    const lines = fileContent.split(/\r?\n/).filter(l => l.trim());
    if (lines.length < 2) {
      throw new BadRequestException('File is empty or has no data rows');
    }

    // Detect format from header
    const header = lines[0].toLowerCase();
    let rows: ParsedRow[];

    if (header.includes('check in') || header.includes('checkin') || format === 'zkteco-biotime') {
      rows = this.parseDailySummary(lines, result);
    } else if (header.includes('status') || header.includes('punch')) {
      rows = this.parseRawPunch(lines, result);
    } else {
      rows = this.parseDailySummary(lines, result);
    }

    // Get employee map
    const employees = await this.prisma.employee.findMany({
      where: { tenantId },
      select: { id: true, employeeCode: true },
    });
    const empMap = new Map<string, string>();
    for (const emp of employees) {
      if (emp.employeeCode) {
        empMap.set(emp.employeeCode.trim(), emp.id);
      }
    }

    // Process rows
    for (const row of rows) {
      const employeeId = empMap.get(row.enrollNo.trim());
      if (!employeeId) {
        result.skipped++;
        continue;
      }

      const attendanceDate = this.parseDate(row.date);
      if (!attendanceDate) {
        result.errors.push({ row: rows.indexOf(row) + 2, reason: `Invalid date: ${row.date}` });
        continue;
      }

      // Calculate hours
      let hours = 0;
      if (row.checkIn && row.checkOut) {
        hours = this.calculateHours(row.checkIn, row.checkOut);
      }

      // Upsert attendance
      const existing = await this.prisma.attendance.findFirst({
        where: {
          employeeId,
          attendanceDate: {
            gte: new Date(attendanceDate.setHours(0, 0, 0, 0)),
            lt: new Date(attendanceDate.setHours(23, 59, 59, 999)),
          },
        },
      });

      if (existing) {
        await this.prisma.attendance.update({
          where: { id: existing.id },
          data: {
            checkIn: row.checkIn || existing.checkIn,
            checkOut: row.checkOut || existing.checkOut,
            hours: hours || existing.hours,
            source: 'IMPORT',
          },
        });
        result.updated++;
      } else {
        await this.prisma.attendance.create({
          data: {
            employeeId,
            attendanceDate: new Date(attendanceDate.setHours(0, 0, 0, 0)),
            checkIn: row.checkIn || null,
            checkOut: row.checkOut || null,
            hours,
            source: 'IMPORT',
          },
        });
        result.imported++;
      }
    }

    return result;
  }

  private parseDailySummary(lines: string[], result: ImportResult): ParsedRow[] {
    const rows: ParsedRow[] = [];
    // Skip header
    for (let i = 1; i < lines.length; i++) {
      const cols = this.splitCsvLine(lines[i]);
      if (cols.length < 5) {
        result.errors.push({ row: i + 1, reason: 'Insufficient columns' });
        continue;
      }
      rows.push({
        enrollNo: cols[0].trim(),
        name: cols[1].trim(),
        date: cols[2].trim(),
        checkIn: this.normalizeTime(cols[3].trim()),
        checkOut: this.normalizeTime(cols[4].trim()),
      });
    }
    return rows;
  }

  private parseRawPunch(lines: string[], result: ImportResult): ParsedRow[] {
    // Group punches by employee+date, first IN = checkIn, last OUT = checkOut
    const punchMap = new Map<string, { enrollNo: string; name: string; date: string; checkIn: string; checkOut: string }>();

    for (let i = 1; i < lines.length; i++) {
      const cols = this.splitCsvLine(lines[i]);
      if (cols.length < 5) {
        result.errors.push({ row: i + 1, reason: 'Insufficient columns' });
        continue;
      }
      const enrollNo = cols[0].trim();
      const name = cols[1].trim();
      const date = cols[2].trim();
      const time = this.normalizeTime(cols[3].trim());
      const status = cols[4].trim().toUpperCase();

      const key = `${enrollNo}|${date}`;
      if (!punchMap.has(key)) {
        punchMap.set(key, { enrollNo, name, date, checkIn: '', checkOut: '' });
      }
      const entry = punchMap.get(key)!;
      if (status === 'IN' || status === '0') {
        if (!entry.checkIn || time < entry.checkIn) entry.checkIn = time;
      } else {
        if (!entry.checkOut || time > entry.checkOut) entry.checkOut = time;
      }
    }

    return Array.from(punchMap.values());
  }

  private splitCsvLine(line: string): string[] {
    // Handle quoted CSV fields
    const result: string[] = [];
    let current = '';
    let inQuotes = false;
    for (const char of line) {
      if (char === '"') {
        inQuotes = !inQuotes;
      } else if (char === ',' && !inQuotes) {
        result.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    result.push(current);
    return result;
  }

  private parseDate(dateStr: string): Date | null {
    // Try multiple formats: YYYY-MM-DD, DD/MM/YYYY, MM/DD/YYYY
    if (!dateStr) return null;

    // ISO format
    if (/^\d{4}-\d{2}-\d{2}/.test(dateStr)) {
      const d = new Date(dateStr);
      return isNaN(d.getTime()) ? null : d;
    }

    // DD/MM/YYYY
    const parts = dateStr.split(/[\/\-\.]/);
    if (parts.length === 3) {
      const [a, b, c] = parts.map(Number);
      if (c > 1900) {
        // DD/MM/YYYY
        const d = new Date(c, b - 1, a);
        return isNaN(d.getTime()) ? null : d;
      } else if (a > 1900) {
        // YYYY/MM/DD
        const d = new Date(a, b - 1, c);
        return isNaN(d.getTime()) ? null : d;
      }
    }

    return null;
  }

  private normalizeTime(time: string): string {
    if (!time) return '';
    // Remove AM/PM and normalize to HH:mm
    const cleaned = time.replace(/\s*(AM|PM|am|pm)\s*/, '').trim();
    const parts = cleaned.split(':');
    if (parts.length >= 2) {
      const h = parts[0].padStart(2, '0');
      const m = parts[1].padStart(2, '0');
      return `${h}:${m}`;
    }
    return time;
  }

  private calculateHours(checkIn: string, checkOut: string): number {
    if (!checkIn || !checkOut) return 0;
    const [inH, inM] = checkIn.split(':').map(Number);
    const [outH, outM] = checkOut.split(':').map(Number);
    const inMinutes = inH * 60 + inM;
    const outMinutes = outH * 60 + outM;
    const diff = outMinutes - inMinutes;
    return diff > 0 ? Math.round((diff / 60) * 100) / 100 : 0;
  }
}
