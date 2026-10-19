/**
 * Route path constants.
 *
 * Kept in one module so screens, the route policy and the deep-link handler can
 * reference the same strings instead of re-typing `'/update-password'` in five
 * places and eventually disagreeing.
 */

export const ROUTES = {
  home: '/dashboard',
  signIn: '/sign-in',
  signUp: '/sign-up',
  resetPassword: '/reset-password',
  updatePassword: '/update-password',
  lessons: '/lessons',
  courses: '/courses',
  assistant: '/assistant',
  chat: '/chat',
  community: '/community',
  presentations: '/presentations',
  lab: '/lab',
  progress: '/progress',
  plans: '/plans',
  profile: '/profile',
  settings: '/settings',
} as const;

export const UPDATE_PASSWORD_ROUTE = ROUTES.updatePassword;