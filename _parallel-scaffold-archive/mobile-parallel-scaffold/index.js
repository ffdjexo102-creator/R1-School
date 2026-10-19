import { registerRootComponent } from 'expo';

import App from './App';

// registerRootComponent calls AppRegistry.registerComponent('main', () => App)
// and ensures the environment is set up appropriately for Expo Go / native
// builds. It is the single entry point for the R1 University mobile client.
registerRootComponent(App);