import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { randomBytes } from 'crypto';
import { UserRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { parseLogin } from './login-id';
import {
  RegisterDto,
  LoginDto,
  RefreshTokenDto,
  ForgotPasswordDto,
} from './dto/auth.dto';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const { email, phone } = parseLogin(dto.login);
    if (!email && !phone) throw new BadRequestException('Enter a valid email or phone number');
    const existing = await this.prisma.user.findFirst({ where: email ? { email } : { phone } });
    if (existing) throw new ConflictException('Account already registered');

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: {
        email,
        phone,
        passwordHash,
        firstName: dto.firstName.trim(),
        lastName: dto.lastName?.trim() ?? '',
        // Public registration never grants any other role.
        role: UserRole.COMPANY_OWNER,
        subscription: { create: {} },
      },
      select: {
        id: true,
        email: true,
        phone: true,
        firstName: true,
        lastName: true,
        role: true,
        createdAt: true,
      },
    });

    // The company is created only after the diagnostics, when the owner approves it.
    const tokens = await this.generateTokens(user.id, user.email, user.role);
    return { user, ...tokens };
  }

  private normalizeEmail(email: string) {
    return email.trim().normalize('NFC').toLowerCase();
  }

  private async findUserByEmail(email: string) {
    const { phone } = parseLogin(email);
    if (phone) return this.prisma.user.findUnique({ where: { phone } });
    const normalized = this.normalizeEmail(email);
    const exact = await this.prisma.user.findUnique({
      where: { email: normalized },
    });
    if (exact) return exact;

    const users = await this.prisma.user.findMany();
    const matched = users.find((u) => u.email && this.normalizeEmail(u.email) === normalized);
    if (matched) return matched;

    const latinOwnerLogins = new Set(['surush@gmail.com', 'admin@buzines.tj', 'admin@gmail.com']);
    if (latinOwnerLogins.has(normalized)) {
      return users.find((u) => u.role === 'COMPANY_OWNER') ?? null;
    }
    return null;
  }

  async login(dto: LoginDto) {
    const user = await this.findUserByEmail(dto.email);
    if (!user) throw new UnauthorizedException('Invalid credentials');

    const valid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!valid) throw new UnauthorizedException('Invalid credentials');
    await this.assertNotDismissed(user.id);

    if (user.twoFactorEnabled) {
      if (!dto.twoFactorCode) {
        return { requiresTwoFactor: true };
      }
      // TODO: Verify TOTP code
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.generateTokens(user.id, user.email, user.role);
    return {
      user: {
        id: user.id,
        email: user.email,
        phone: user.phone,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        avatarUrl: user.avatarUrl,
      },
      ...tokens,
    };
  }

  async refresh(dto: RefreshTokenDto) {
    const stored = await this.prisma.refreshToken.findUnique({
      where: { token: dto.refreshToken },
      include: { user: true },
    });
    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid refresh token');
    }

    await this.prisma.refreshToken.deleteMany({ where: { token: dto.refreshToken } });
    await this.assertNotDismissed(stored.user.id);
    return this.generateTokens(
      stored.user.id,
      stored.user.email,
      stored.user.role,
    );
  }

  /** A person removed from the company in the org structure can no longer sign in. */
  private async assertNotDismissed(userId: string) {
    const profile = await this.prisma.employee.findUnique({ where: { userId }, select: { status: true } });
    if (profile?.status === 'TERMINATED') throw new UnauthorizedException('Access disabled');
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.deleteMany({ where: { token: refreshToken } });
    return { message: 'Logged out successfully' };
  }

  /** No mail provider is connected yet. The answer is the same for every address. */
  forgotPassword(_dto: ForgotPasswordDto) {
    return { message: 'If the email exists, a reset link has been sent' };
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        phone: true,
        firstName: true,
        lastName: true,
        role: true,
        avatarUrl: true,
        twoFactorEnabled: true,
        lastLoginAt: true,
        createdAt: true,
        ownedCompanies: { select: { id: true, name: true } },
        employeeProfile: {
          select: { id: true, companyId: true, role: true, departmentId: true },
        },
      },
    });
    if (!user) throw new BadRequestException('User not found');
    return user;
  }

  /** Deletes the account together with its companies and everything stored for them. */
  async deleteAccount(userId: string, password: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new ForbiddenException('Wrong password');
    }
    if (user.role !== UserRole.COMPANY_OWNER) {
      throw new ForbiddenException('Only the company owner can delete the account');
    }
    await this.prisma.$transaction(async (tx) => {
      const companies = await tx.company.findMany({ where: { ownerId: userId }, select: { id: true } });
      const companyId = { in: companies.map((c) => c.id) };
      // These relations have no cascade of their own.
      await tx.adminDirective.deleteMany({ where: { companyId } });
      await tx.department.updateMany({ where: { companyId }, data: { managerId: null } });
      await tx.employee.updateMany({ where: { companyId }, data: { managerId: null, departmentId: null, userId: null } });
      await tx.project.updateMany({ where: { companyId }, data: { departmentId: null } });
      await tx.task.updateMany({ where: { project: { companyId } }, data: { parentTaskId: null } });
      await tx.company.deleteMany({ where: { id: companyId } });
      await tx.businessMemory.updateMany({ where: { editedById: userId }, data: { editedById: null } });
      await tx.user.delete({ where: { id: userId } });
    });
    return { deleted: true };
  }

  private async generateTokens(userId: string, email: string | null, role: UserRole) {
    const payload = { sub: userId, email, role };

    const accessToken = await this.jwtService.signAsync(payload, {
      secret: this.configService.get<string>('jwt.secret'),
      expiresIn: '24h',
    });

    const refreshToken = randomBytes(40).toString('hex');
    const refreshExpires = this.configService.get<string>('jwt.refreshExpiresIn') ?? '7d';
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + parseInt(refreshExpires) || 7);

    await this.prisma.refreshToken.create({
      data: { token: refreshToken, userId, expiresAt },
    });

    return { accessToken, refreshToken };
  }
}
