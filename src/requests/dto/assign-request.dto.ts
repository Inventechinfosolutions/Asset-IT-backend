import { IsNotEmpty, IsString, IsUUID } from 'class-validator';

export class AssignRequestDto {
  @IsString()
  @IsNotEmpty({ message: 'Assignee is required' })
  @IsUUID('4', { message: 'assigneeId must be a valid user id' })
  assigneeId: string;
}
