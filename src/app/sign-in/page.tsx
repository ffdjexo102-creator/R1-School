import { redirect } from 'next/navigation';

/** Legacy alias — the sign-in screen lives at /auth/login. */
export default function SignInPage() {
  redirect('/auth/login');
}
