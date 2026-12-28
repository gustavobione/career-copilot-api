import { Injectable, Logger } from '@nestjs/common';
import { termKey } from '../cv-import/spans.js';
import { writePersonalData } from '../common/write-personal-data.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { HiddenTerm } from './hidden-terms.schema.js';

/** The terms the owner asked to hide, kept until taken back. */
@Injectable()
export class HiddenTermsService {
  private readonly logger = new Logger(HiddenTermsService.name);

  constructor(private readonly prisma: PrismaService) {}

  /** In the order they were added. */
  list(): Promise<HiddenTerm[]> {
    return this.prisma.hiddenTerm.findMany({
      select: { id: true, value: true },
      orderBy: { id: 'asc' },
    });
  }

  /** A term already there, however cased and accented, is not added again. */
  async add(values: string[]): Promise<void> {
    const data = values
      .map((value) => value.normalize('NFC').trim().replace(/\s+/g, ' '))
      .map((value) => ({ value, key: termKey(value) }))
      .filter(({ key }) => key);
    if (data.length === 0) return;
    await writePersonalData(this.logger, 'os termos ocultos', () =>
      // The database drops the repeats, so two writers cannot lose a term.
      this.prisma.hiddenTerm.createMany({ data, skipDuplicates: true }),
    );
  }

  async remove(id: number): Promise<void> {
    await this.prisma.hiddenTerm.deleteMany({ where: { id } });
  }
}
