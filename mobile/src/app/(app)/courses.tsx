/**
 * Course Generator — reserved for Agent 2.
 *
 * The route exists and is reachable (from the dashboard's quick-access grid) so
 * the navigation graph is complete; the screen itself is a placeholder.
 */

import React from 'react';

import { Screen } from '@/design/components/Screen';
import { FeaturePlaceholder } from '@/components/FeaturePlaceholder';

export default function CoursesScreen() {
  return (
    <Screen scroll>
      <FeaturePlaceholder featureId="courses" />
    </Screen>
  );
}