import { redirect } from 'next/navigation';

/** Legacy alias — the sign-up screen lives at /auth/signup. */
export default function SignupPage() {
  redirect('/auth/signup');
}
