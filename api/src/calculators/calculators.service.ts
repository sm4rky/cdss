import { Injectable } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import type { PublicCalculatorDto } from '@/calculators/public-calculator.dto';

@Injectable()
export class CalculatorsService {
  constructor(private readonly prisma: PrismaService) {}

  async getPublicCalculators(): Promise<PublicCalculatorDto[]> {
    const calculators = await this.prisma.calculator.findMany({
      where: {
        publicModelVersion: {
          is: {
            status: 'READY',
            calculatorVersion: { is: { status: 'READY', version: { gt: 0 } } },
          },
        },
      },
      orderBy: [{ name: 'asc' }, { id: 'asc' }],
      select: {
        id: true,
        name: true,
        publicModelVersion: {
          select: {
            id: true,
            calculatorVersion: {
              select: { id: true, calculatorId: true, version: true },
            },
          },
        },
      },
    });

    return calculators.flatMap(({ id, name, publicModelVersion: model }) => {
      // The publication FK alone does not constrain the model's calculator.
      if (!model || model.calculatorVersion.calculatorId !== id) return [];

      return [
        {
          id,
          name,
          calculatorVersionId: model.calculatorVersion.id,
          version: model.calculatorVersion.version,
          modelVersionId: model.id,
        },
      ];
    });
  }
}
