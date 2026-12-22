import { IsString, MaxLength, MinLength } from "class-validator"

/**
 * `email` keeps its name (the login throttle and client send it), but in
 * Active Directory mode it also accepts a Windows username — "jdoe" or
 * "NCBA\\jdoe" — so it's validated as a non-empty string rather than an
 * email. A wrong value simply fails sign-in with the generic error.
 */
export class LoginDto {
  @IsString()
  @MinLength(1)
  @MaxLength(256)
  email!: string

  @IsString()
  @MinLength(1)
  @MaxLength(512)
  password!: string
}
