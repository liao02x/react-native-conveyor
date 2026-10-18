// Worklets: use the library's Jest mock (recommended in the Worklets testing guide).
// The web implementation throws from `getUIRuntimeHolder`, which Gesture Handler 3 calls on init.
jest.mock('react-native-worklets', () => require('react-native-worklets/src/mock'));

require('react-native-reanimated').setUpTests();
