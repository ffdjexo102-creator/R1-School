/**
 * Route path constants.
 *
 * Kept in one module so screens, the route policy and the deep-link handler can
 * reference the same strings instead of re-typing `'/update-password'` in five
 * places and eventually disagreeing.
 */

export const ROUTES = {
  home: '/community',
  signIn: '/sign-in',
  signUp: '/sign-up',
  resetPassword: '/reset-password',
  updatePassword: '/update-password',
  lessons: '/lessons',
  lessonsNew: '/lessons/new',
  assessments: '/assessments',
  courses: '/courses',
  assistant: '/assistant',
  chat: '/chat',
  chatNew: '/chat/new',
  community: '/community',
  presentations: '/presentations',
  lab: '/lab',
  progress: '/progress',
  plans: '/plans',
  notifications: '/notifications',
  staff: '/staff',
  profile: '/profile',
  settings: '/settings',
  r1tube: '/r1tube',
  r1tubeLibrary: '/r1tube/library',
  r1tubeChannel: '/r1tube/channel',
  r1tubeSubscriptions: '/r1tube/subscriptions',
  r1tubeHistory: '/r1tube/history',
  r1tubeLiked: '/r1tube/liked',
  r1tubeLater: '/r1tube/later',
} as const;

/** `/lab/<simId>` — interactive PhET simulation workspace. */
export function labSimPath(simId: string): string {
  return `${ROUTES.lab}/${simId}`;
}

/** `/r1tube/<videoId>` — the watch page. */
export function r1tubeVideoPath(videoId: string): string {
  return `${ROUTES.r1tube}/${videoId}`;
}

/** `/r1tube/channel/<teacherId>` — a public teacher channel. */
export function r1tubeChannelPath(teacherId: string): string {
  return `${ROUTES.r1tubeChannel}/${teacherId}`;
}

export const UPDATE_PASSWORD_ROUTE = ROUTES.updatePassword;