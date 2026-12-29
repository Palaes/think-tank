namespace DateUtil {
	export type Unit = "year" | "month" | "week" | "day" | "hour" | "minute" | "second";

	export interface Parts {
		year: string;
		month: string;
		day: string;
		hours: string;
		minutes: string;
		seconds: string;
	}

	export interface Delta {
		months: number;
		days: number;
		seconds: number;
	}

	export function toUTCParts(time: number): Parts {
		const date = new Date(time);
		return {
			year: String(date.getUTCFullYear()),
			month: String(1 + date.getUTCMonth()).padStart(2, "0"),
			day: String(date.getUTCDate()).padStart(2, "0"),
			hours: String(date.getUTCHours()).padStart(2, "0"),
			minutes: String(date.getUTCMinutes()).padStart(2, "0"),
			seconds: String(date.getUTCSeconds()).padStart(2, "0")
		};
	}

	export function toLocalParts(time: number): Parts {
		const date = new Date(time);
		return {
			year: String(date.getFullYear()),
			month: String(1 + date.getMonth()).padStart(2, "0"),
			day: String(date.getDate()).padStart(2, "0"),
			hours: String(date.getHours()).padStart(2, "0"),
			minutes: String(date.getMinutes()).padStart(2, "0"),
			seconds: String(date.getSeconds()).padStart(2, "0")
		};
	}

	export function toUTCDate(time: number): string {
		const { year, month, day } = toUTCParts(time);
		return `${year}-${month}-${day}`;
	}

	export function toLocalDate(time: number): string {
		const { year, month, day } = toLocalParts(time);
		return `${year}-${month}-${day}`;
	}

	export function toUTCTime(time: number): string {
		const { hours, minutes } = toUTCParts(time);
		return `${hours}:${minutes}`;
	}

	export function toLocalTime(time: number): string {
		const { hours, minutes } = toLocalParts(time);
		return `${hours}:${minutes}`;
	}

	export function toUTCFull(time: number): string {
		const { year, month, day, hours, minutes } = toUTCParts(time);
		return `${year}-${month}-${day} ${hours}:${minutes}`;
	}

	export function toLocalFull(time: number): string {
		const { year, month, day, hours, minutes } = toLocalParts(time);
		return `${year}-${month}-${day} ${hours}:${minutes}`;
	}

	export function toUTCWhen(timeValue: number, useTime: boolean): string {
		if (timeValue == null) {
			return null;
		}
		if (useTime) {
			const { hours, minutes, seconds } = toUTCParts(timeValue);
			return `${toUTCDate(timeValue)}-${hours}:${minutes}:${seconds}`;
		}
		return toUTCDate(timeValue);
	}

	export function toLocalWhen(timeValue: number, useTime: boolean): string {
		if (timeValue == null) {
			return null;
		}
		if (useTime) {
			const { hours, minutes, seconds } = toLocalParts(timeValue);
			return `${toLocalDate(timeValue)}-${hours}:${minutes}:${seconds}`;
		}
		return toLocalDate(timeValue);
	}

	export function parseUnit(value: string): Unit {
		const lower = value.toLowerCase();
		if (lower == "y" || lower == "year" || lower == "years") {
			return "year";
		}
		if (value == "M" || lower == "month" || lower == "months") {
			return "month";
		}
		if (lower == "w" || lower == "week" || lower == "weeks") {
			return "week";
		}
		if (lower == "d" || lower == "day" || lower == "days") {
			return "day";
		}
		if (lower == "h" || lower == "hour" || lower == "hours") {
			return "hour";
		}
		if (value == "m" || lower == "minute" || lower == "minutes") {
			return "minute";
		}
		if (lower == "s" || lower == "second" || lower == "seconds") {
			return "second";
		}
		return null;
	}

	export function parseDelta(value: string): Delta {
		const parts = value.split(/(\d+)-?([A-Za-z]+)[-+]?/g);
		let months = 0;
		let days = 0;
		let seconds = 0;
		while (true) {
			if (parts.shift()) {
				// expected one empty
				return null;
			}
			if (parts.length == 0) {
				// end of input
				return { months, days, seconds };
			}
			const number = parseInt(parts.shift());
			const unit = parseUnit(parts.shift());
			if (unit == "year") {
				months += 12 * number;
			} else if (unit == "month") {
				months += number;
			} else if (unit == "week") {
				days += 7 * number;
			} else if (unit == "day") {
				days += number;
			} else if (unit == "hour") {
				seconds += 3600 * number;
			} else if (unit == "minute") {
				seconds += 60 * number;
			} else if (unit == "second") {
				seconds += number;
			} else {
				// wrong unit
				return null;
			}
		}
	}

	export function formatDelta(delta: Delta): string {
		const parts = {
			Y: Math.floor(delta.months / 12),
			M: delta.months % 12,
			W: Math.floor(delta.days / 7),
			D: delta.days % 7,
			h: Math.floor(delta.seconds / 3600),
			m: Math.floor(delta.seconds / 60) % 60,
			s: delta.seconds % 60
		}
		let result = "";
		for (const unit in parts) {
			const amount = parts[unit];
			if (amount) {
				result += amount;
				result += unit;
			}
		}
		return result || "0s";
	}

	export function parseAbsolute(time: number, value: string): number {
		const date = new Date(time);
		const numbers = value.split(/[-:]/).map(Number);
		if (value.match(/\d\d\d\d-\d\d-\d\d-\d\d:\d\d:\d\d/)) {
			// full format
		} else if (value.match(/\d\d\d\d-\d\d-\d\d-\d\d:\d\d/)) {
			numbers.push(0);
		} else if (value.match(/\d\d\d\d-\d\d-\d\d/)) {
			numbers.push(6, 0, 0);
		} else if (value.match(/\d\d\d\d-\d\d/)) {
			numbers.push(1, 6, 0, 0);
		} else if (value.match(/\d\d\d\d/)) {
			numbers.push(1, 1, 6, 0, 0);
		} else if (value.match(/\d\d-\d\d-\d\d:\d\d:\d\d/)) {
			numbers.unshift(date.getFullYear())
		} else if (value.match(/\d\d-\d\d-\d\d:\d\d/)) {
			numbers.unshift(date.getFullYear())
			numbers.push(0);
		} else if (value.match(/\d\d-\d\d/)) {
			numbers.unshift(date.getFullYear())
			numbers.push(6, 0, 0);
		} else if (value.match(/\d\d:\d\d:\d\d/)) {
			numbers.unshift(date.getFullYear(), 1 + date.getMonth(), date.getDate())
		} else if (value.match(/\d\d:\d\d/)) {
			numbers.unshift(date.getFullYear(), 1 + date.getMonth(), date.getDate())
			numbers.push(0);
		} else {
			return null;
		}
		date.setFullYear(numbers[0]);
		date.setMonth(numbers[1] - 1);
		date.setDate(numbers[2]);
		date.setHours(numbers[3]);
		date.setMinutes(numbers[4]);
		date.setSeconds(numbers[5]);
		date.setMilliseconds(0);
		return date.getTime();
	}

	export function stepDate(time: number, delta: Delta): number {
		const date = new Date(time);
		date.setMonth(date.getMonth() + delta.months);
		date.setDate(date.getDate() + delta.days);
		date.setSeconds(date.getSeconds() + delta.seconds);
		return date.getTime();
	}
}

class DateGapHandler {
	private prevTime = 0;
	private lastTime = 0;
	private lastDate: string;
	private prevGap: number;
	private lastGap: number;
	private precision: number;

	public constructor(lastGap: number, prevGap: number, precision: number) {
		this.lastGap = lastGap;
		this.prevGap = prevGap;
		this.precision = precision;
	}

	public check(currTime: number): any {
		const currDate = DateUtil.toLocalDate(currTime);
		if (this.lastDate == currDate) {
			if (currTime - this.prevTime > this.prevGap || currTime - this.lastTime > this.lastGap) {
				this.prevTime = currTime;
				this.lastTime = currTime;
				return {
					time: DateUtil.toLocalTime(currTime - currTime % this.precision)
				};
			}
		} else {
			this.prevTime = currTime;
			this.lastTime = currTime;
			this.lastDate = currDate;
			return {
				date: currDate,
				time: DateUtil.toLocalTime(currTime - currTime % this.precision)
			};
		}
		this.prevTime = currTime;
		return {};
	}
}

interface WhenValue {
	time: number;
	hasTime: boolean;
}