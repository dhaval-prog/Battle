// The time of day for this load (Settings › Time of day: world/timeOfDay.js), put into the look before anything
// that reads it is made: imported first by main.js, ahead of the effects that take their colours at load.
import { settings } from '../settings.js';
import { applyTimeOfDay } from './timeOfDay.js';

export const timeNow = applyTimeOfDay(settings.timeOfDay ?? 'afternoon');
