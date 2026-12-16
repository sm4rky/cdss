import { Type } from 'class-transformer';
import {
  IsDefined,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

class SubscriptionKeysDto {
  @IsString() @Matches(/^[A-Za-z0-9_-]{87}$/) p256dh!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{22}$/) auth!: string;
}

export class PushEndpointDto {
  @IsString() @MaxLength(2048) endpoint!: string;
}

export class RegisterPushSubscriptionDto extends PushEndpointDto {
  @IsOptional() @IsInt() @Min(0) expirationTime?: number | null;

  @IsDefined()
  @IsObject()
  @ValidateNested()
  @Type(() => SubscriptionKeysDto)
  keys!: SubscriptionKeysDto;
}
