import {
  Controller,
  Injectable,
  Req,
  Sse,
  UnauthorizedException,
  UseGuards,
  type CanActivate,
  type ExecutionContext,
  type MessageEvent,
} from '@nestjs/common';
import type { Observable } from 'rxjs';
import { AccessTokenGuard } from '@/auth/access-token.guard';
import { ClinicianGuard, type ClinicianRequest } from '@/auth/clinician.guard';
import { TrainingEventsService } from '@/training/training-events.service';

@Injectable()
export class TrainingEventsGuard implements CanActivate {
  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest<ClinicianRequest>();
    const expiresAt = request.auth.expiresAt;
    if (!expiresAt || !Number.isFinite(expiresAt) || expiresAt <= Date.now())
      throw new UnauthorizedException('A valid token expiry is required.');
    return true;
  }
}

@Controller('training-runs')
@UseGuards(AccessTokenGuard, ClinicianGuard, TrainingEventsGuard)
export class TrainingEventsController {
  constructor(private readonly events: TrainingEventsService) {}

  @Sse('events')
  stream(@Req() request: ClinicianRequest): Observable<MessageEvent> {
    return this.events.stream(request.auth.expiresAt!);
  }
}
