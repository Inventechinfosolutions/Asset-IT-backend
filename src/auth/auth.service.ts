import { Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';

import { User } from '../users/entities/user.entity';
import { UsersService } from '../users/users.service';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  constructor(
    private readonly usersService: UsersService,
    private readonly jwtService: JwtService,
  ) {}

  async login(dto: LoginDto) {
    const user = await this.usersService.findByAliasName(dto.aliasName);
    if (!user) {
      throw new UnauthorizedException('Invalid alias name or password');
    }

    const valid = await bcrypt.compare(dto.password, user.password);
    if (!valid) {
      throw new UnauthorizedException('Invalid alias name or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException('Account is deactivated');
    }

    return this.buildAuthResponse(user);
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
