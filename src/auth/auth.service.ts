import {
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const aliasName = dto.aliasName?.trim() || '';
    this.logger.log(`Login attempt for aliasName="${aliasName}"`);

    const user = await this.usersService.findByAliasName(aliasName);
    if (!user) {
      this.logger.warn(
        `Login failed: user not found for aliasName="${aliasName}"`,
      );
      throw new UnauthorizedException('Invalid alias name or password');
    }

    const valid = await bcrypt.compare(dto.password, user.password);
    if (!valid) {
      this.logger.warn(
        `Login failed: invalid password for aliasName="${user.aliasName}" id=${user.id}`,
      );
      throw new UnauthorizedException('Invalid alias name or password');
    }

    if (!user.isActive) {
      this.logger.warn(
        `Login failed: account deactivated for aliasName="${user.aliasName}" id=${user.id}`,
      );
      throw new UnauthorizedException('Account is deactivated');
    }

    const response = await this.buildAuthResponse(user);
    this.logger.log(
      `Login success for aliasName="${user.aliasName}" id=${user.id} role=${user.role}`,
    );
    return response;
  }

  private async buildAuthResponse(user: User) {
    const payload = {
      sub: user.id,
      aliasName: user.aliasName,
      role: user.role,
    };

    const firstName =
      user.profile?.firstName || user.profile?.aliasName || user.aliasName;
    const lastName = user.profile?.lastName ?? null;
    const displayName = lastName
      ? `${firstName} ${lastName}`
      : firstName;

    return {
      accessToken: await this.jwtService.signAsync(payload),
      user: {
        id: user.id,
        name: displayName,
        aliasName: user.aliasName,
        role: user.role,
        mustChangePassword: Boolean(user.mustChangePassword),
      },
    };
  }

  async changePassword(
    userId: string,
    oldPassword: string,
    newPassword: string,
    confirmNewPassword: string,
  ) {
    return this.usersService.changePassword(
      userId,
      oldPassword,
      newPassword,
      confirmNewPassword,
    );
  }
}
