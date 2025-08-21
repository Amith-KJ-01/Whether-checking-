/* Weatherly — Single-file JS (root) */
(function () {
	"use strict";

	const elements = {
		cityInput: document.getElementById("cityInput"),
		searchForm: document.getElementById("searchForm"),
		locateBtn: document.getElementById("locateBtn"),
		currentCard: document.getElementById("current"),
		currentTemp: document.getElementById("currentTemp"),
		currentCond: document.getElementById("currentCond"),
		cityName: document.getElementById("cityName"),
		dateTime: document.getElementById("dateTime"),
		humidity: document.getElementById("humidity"),
		wind: document.getElementById("wind"),
		pressure: document.getElementById("pressure"),
		feelsLike: document.getElementById("feelsLike"),
		forecastList: document.getElementById("forecastList"),
		loadingOverlay: document.getElementById("loadingOverlay"),
		toast: document.getElementById("toast"),
		unitC: document.getElementById("unitC"),
		unitF: document.getElementById("unitF"),
		themeToggle: document.getElementById("themeToggle"),
	};

	const STORAGE_KEYS = {
		lastCity: "weatherly:lastCity",
		units: "weatherly:units",
		theme: "weatherly:theme",
	};

	const Unit = { C: "metric", F: "imperial" };

	let state = {
		units: localStorage.getItem(STORAGE_KEYS.units) || Unit.C,
		city: localStorage.getItem(STORAGE_KEYS.lastCity) || "",
		theme: localStorage.getItem(STORAGE_KEYS.theme) || "light",
	};

	function showToast(message) {
		elements.toast.textContent = message;
		elements.toast.classList.remove("hidden");
		setTimeout(() => elements.toast.classList.add("hidden"), 2600);
	}

	function setLoading(isLoading) {
		elements.loadingOverlay.classList.toggle("hidden", !isLoading);
		if (!isLoading) document.querySelectorAll(".loading").forEach(el => el.classList.remove("loading"));
	}

	function setTheme(theme) {
		document.documentElement.classList.toggle("dark", theme === "dark");
		localStorage.setItem(STORAGE_KEYS.theme, theme);
		state.theme = theme;
	}

	function setUnits(units) {
		state.units = units;
		localStorage.setItem(STORAGE_KEYS.units, units);
		elements.unitC.classList.toggle("active", units === Unit.C);
		elements.unitF.classList.toggle("active", units === Unit.F);
	}

	function getDayName(dateStr, tz) {
		try { return new Date(dateStr).toLocaleDateString([], { timeZone: tz, weekday: "short" }); }
		catch { return new Date(dateStr).toLocaleDateString([], { weekday: "short" }); }
	}

	function weatherCodeToSky(code) {
		if ([0].includes(code)) return "clear";
		if ([1,2,3].includes(code)) return "clouds";
		if ([51,53,55,61,63,65,80,81,82].includes(code)) return "rain";
		if ([71,73,75,77,85,86].includes(code)) return "snow";
		if ([95,96,99].includes(code)) return "storm";
		return "clouds";
	}

	// Icons are removed; we keep a background change only

	function setDynamicBackground(sky) { document.body.setAttribute("data-sky", sky); }

	async function geocodeCity(city) {
		const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
		const res = await fetch(url);
		if (!res.ok) throw new Error("Failed to geocode city");
		const data = await res.json();
		if (!data.results || !data.results.length) throw new Error("City not found");
		const item = data.results[0];
		const name = [item.name, item.admin1, item.country].filter(Boolean).join(", ");
		return { name, lat: item.latitude, lon: item.longitude };
	}

	async function reverseGeocode(lat, lon) {
		const url = `https://geocoding-api.open-meteo.com/v1/reverse?latitude=${lat}&longitude=${lon}&language=en&format=json`;
		const res = await fetch(url);
		if (!res.ok) throw new Error("Failed to reverse geocode");
		const data = await res.json();
		const item = data.results && data.results[0];
		return item ? [item.name, item.admin1, item.country].filter(Boolean).join(", ") : "Your location";
	}

	async function fetchWeather(lat, lon, tz) {
		const unitIsMetric = state.units === Unit.C;
		const params = new URLSearchParams({
			latitude: String(lat), longitude: String(lon),
			hourly: "relative_humidity_2m,pressure_msl,apparent_temperature,weathercode",
			daily: "weathercode,temperature_2m_max,temperature_2m_min",
			current_weather: "true",
			temperature_unit: unitIsMetric ? "celsius" : "fahrenheit",
			windspeed_unit: unitIsMetric ? "kmh" : "mph",
			timezone: tz || "auto",
		});
		const res = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`);
		if (!res.ok) throw new Error("Weather service unavailable");
		return res.json();
	}

	function nearestIndex(isoTimes) {
		const now = Date.now();
		let idx = 0, diffMin = Infinity;
		for (let i = 0; i < isoTimes.length; i++) {
			const d = Math.abs(new Date(isoTimes[i]).getTime() - now);
			if (d < diffMin) { diffMin = d; idx = i; }
		}
		return idx;
	}

	function renderCurrent(city, data) {
		const cw = data.current_weather;
		const tz = data.timezone;
		elements.cityName.textContent = city;
		elements.dateTime.textContent = new Date().toLocaleString([], { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
		elements.currentTemp.textContent = `${Math.round(cw.temperature)}°`;
		elements.currentCond.textContent = weatherCodeToSky(cw.weathercode).replace(/\b\w/g, c => c.toUpperCase());
		// No icon image; background reflects sky
		setDynamicBackground(weatherCodeToSky(cw.weathercode));

		const i = nearestIndex(data.hourly.time);
		elements.humidity.textContent = `${Math.round(data.hourly.relative_humidity_2m[i])}%`;
		elements.pressure.textContent = `${Math.round(data.hourly.pressure_msl[i])} hPa`;
		elements.feelsLike.textContent = `${Math.round(data.hourly.apparent_temperature[i])}°`;
		const wind = cw.windspeed;
		elements.wind.textContent = state.units === Unit.C ? `${Math.round(wind)} km/h` : `${Math.round(wind)} mph`;

		// Sunrise/Sunset if available via daily
		try {
			const todayIdx = 0;
			if (data.daily.sunrise && data.daily.sunset) {
				document.getElementById("sunrise").textContent = new Date(data.daily.sunrise[todayIdx]).toLocaleTimeString([], { timeStyle: "short" });
				document.getElementById("sunset").textContent = new Date(data.daily.sunset[todayIdx]).toLocaleTimeString([], { timeStyle: "short" });
			}
		} catch {}
	}

	function renderForecast(data) {
		const days = data.daily.time;
		const min = data.daily.temperature_2m_min;
		const max = data.daily.temperature_2m_max;
		const codes = data.daily.weathercode;
		const tz = data.timezone;
		elements.forecastList.innerHTML = "";
		const count = Math.min(days.length, 5);
		for (let i = 0; i < count; i++) {
			const card = document.createElement("div");
			card.className = "forecast-card";
			card.innerHTML = `
				<div class="day">${getDayName(days[i], tz)}</div>
				<div class="range">${Math.round(min[i])}° / ${Math.round(max[i])}°</div>
				<div class="bar"></div>
			`;
			elements.forecastList.appendChild(card);
		}
	}

	function isTrustworthyOrigin() {
		const h = location.hostname;
		return window.isSecureContext || h === "localhost" || h === "127.0.0.1" || h === "::1";
	}

	async function lookupIPLocation() {
		try {
			const r = await fetch("https://ipwho.is/");
			const j = await r.json();
			if (j && j.success) return { lat: j.latitude, lon: j.longitude, city: j.city || "Your area" };
			throw new Error("ipwho.is failed");
		} catch {
			const r2 = await fetch("https://ipapi.co/json/");
			const j2 = await r2.json();
			return { lat: j2.latitude, lon: j2.longitude, city: j2.city || "Your area" };
		}
	}

	async function searchCity(city) {
		if (!city) return;
		setLoading(true);
		try {
			const geo = await geocodeCity(city);
			const data = await fetchWeather(geo.lat, geo.lon);
			renderCurrent(geo.name, data);
			renderForecast(data);
			localStorage.setItem(STORAGE_KEYS.lastCity, geo.name);
			state.city = geo.name;
		} catch (e) {
			console.error(e);
			showToast(e.message || "Something went wrong");
		} finally { setLoading(false); }
	}

	async function searchByLocation() {
		const useIPFallback = async (notice) => {
			try {
				if (notice) showToast(notice);
				const ip = await lookupIPLocation();
				const data = await fetchWeather(ip.lat, ip.lon);
				renderCurrent(ip.city, data);
				renderForecast(data);
				localStorage.setItem(STORAGE_KEYS.lastCity, ip.city);
				state.city = ip.city;
			} catch (e) {
				console.error(e);
				showToast("Unable to resolve your location");
			} finally { setLoading(false); }
		};

		setLoading(true);
		const canUseGPS = isTrustworthyOrigin() && "geolocation" in navigator;
		// If GPS is not allowed by origin, fallback immediately
		if (!canUseGPS) return useIPFallback("Using approximate location (HTTPS/localhost needed for GPS)");

		// If the user has explicitly denied permission previously, fallback instantly
		if (navigator.permissions && navigator.permissions.query) {
			try {
				const perm = await navigator.permissions.query({ name: "geolocation" });
				if (perm.state === "denied") {
					return useIPFallback("Location permission denied; using approximate location");
				}
			} catch (_) { /* ignore */ }
		}

		let settled = false;
		const timer = setTimeout(() => { if (!settled) { settled = true; useIPFallback("GPS timed out; using approximate location"); } }, 9000);

		navigator.geolocation.getCurrentPosition(async (pos) => {
			if (settled) return; settled = true; clearTimeout(timer);
			try {
				const { latitude, longitude } = pos.coords;
				const city = await reverseGeocode(latitude, longitude);
				const data = await fetchWeather(latitude, longitude);
				renderCurrent(city, data);
				renderForecast(data);
				localStorage.setItem(STORAGE_KEYS.lastCity, city);
				state.city = city;
			} catch (e) {
				console.error(e);
				return useIPFallback("GPS lookup failed; using approximate location");
			} finally { setLoading(false); }
		}, (err) => {
			if (settled) return; settled = true; clearTimeout(timer);
			let msg = "Unable to get GPS; using approximate location";
			if (err && err.code === 1) msg = "Location permission denied; using approximate location";
			if (err && err.code === 2) msg = "Position unavailable; using approximate location";
			if (err && err.code === 3) msg = "GPS request timed out; using approximate location";
			return useIPFallback(msg);
		}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
	}

	function initTheme() { setTheme(state.theme); }
	function initUnits() { setUnits(state.units); }
	function initEvents() {
		elements.searchForm.addEventListener("submit", (e) => { e.preventDefault(); const v = elements.cityInput.value.trim(); if (v) searchCity(v); });
		elements.locateBtn.addEventListener("click", () => searchByLocation());
		elements.themeToggle.addEventListener("click", () => { setTheme(state.theme === "dark" ? "light" : "dark"); const wrap = document.getElementById("themeIconWrap"); if (wrap) { wrap.classList.remove("spin"); void wrap.offsetWidth; wrap.classList.add("spin"); } });
		elements.unitC.addEventListener("click", () => { if (state.units !== Unit.C) { setUnits(Unit.C); if (state.city) searchCity(state.city); } });
		elements.unitF.addEventListener("click", () => { if (state.units !== Unit.F) { setUnits(Unit.F); if (state.city) searchCity(state.city); } });
	}

	function initLoad() { searchByLocation(); }

	initTheme(); initUnits(); initEvents(); initLoad();
})();

/*
	Weatherly — Modern Weather App (frontend only)
	API: Open-Meteo (no key, free) + Nominatim (geocoding)
*/

(function () {
	"use strict";

	const elements = {
		cityInput: document.getElementById("cityInput"),
		searchForm: document.getElementById("searchForm"),
		locateBtn: document.getElementById("locateBtn"),
		currentCard: document.getElementById("current"),
		currentIcon: document.getElementById("currentIcon"),
		currentTemp: document.getElementById("currentTemp"),
		currentCond: document.getElementById("currentCond"),
		cityName: document.getElementById("cityName"),
		dateTime: document.getElementById("dateTime"),
		humidity: document.getElementById("humidity"),
		wind: document.getElementById("wind"),
		pressure: document.getElementById("pressure"),
		feelsLike: document.getElementById("feelsLike"),
		forecastList: document.getElementById("forecastList"),
		loadingOverlay: document.getElementById("loadingOverlay"),
		toast: document.getElementById("toast"),
		unitC: document.getElementById("unitC"),
		unitF: document.getElementById("unitF"),
		themeToggle: document.getElementById("themeToggle"),
		themeIcon: document.getElementById("themeIcon"),
	};

	const STORAGE_KEYS = {
		lastCity: "weatherly:lastCity",
		units: "weatherly:units",
		theme: "weatherly:theme",
	};

	const Unit = {
		C: "metric",
		F: "imperial",
	};

	let state = {
		units: localStorage.getItem(STORAGE_KEYS.units) || Unit.C,
		city: localStorage.getItem(STORAGE_KEYS.lastCity) || "",
		theme: localStorage.getItem(STORAGE_KEYS.theme) || "light",
	};

	function showToast(message) {
		elements.toast.textContent = message;
		elements.toast.classList.remove("hidden");
		setTimeout(() => {
			elements.toast.classList.add("hidden");
		}, 2600);
	}

	function setLoading(isLoading) {
		elements.loadingOverlay.classList.toggle("hidden", !isLoading);
		[...document.querySelectorAll(".loading")].forEach(el => {
			if (isLoading) return;
			el.classList.remove("loading");
		});
	}

	function setTheme(theme) {
		const root = document.documentElement;
		if (theme === "dark") root.classList.add("dark"); else root.classList.remove("dark");
		localStorage.setItem(STORAGE_KEYS.theme, theme);
		state.theme = theme;
	}

	function toggleTheme() {
		setTheme(state.theme === "dark" ? "light" : "dark");
	}

	function setUnits(units) {
		state.units = units;
		localStorage.setItem(STORAGE_KEYS.units, units);
		elements.unitC.classList.toggle("active", units === Unit.C);
		elements.unitF.classList.toggle("active", units === Unit.F);
	}

	function formatTime(ts, tz) {
		try {
			return new Date(ts).toLocaleString([], { timeZone: tz, hour: "2-digit", minute: "2-digit" });
		} catch (_) {
			return new Date(ts).toLocaleTimeString();
		}
	}

	function getDayName(dateStr, tz) {
		try {
			return new Date(dateStr).toLocaleDateString([], { timeZone: tz, weekday: "short" });
		} catch (_) {
			return new Date(dateStr).toLocaleDateString([], { weekday: "short" });
		}
	}

	function skyToIcon(sky) {
		switch (sky) {
			case "clear": return "clear-day";
			case "clouds": return "cloudy";
			case "rain": return "rain";
			case "snow": return "snow";
			case "storm": return "thunder";
			default: return "partly-cloudy";
		}
	}

	function setDynamicBackground(sky) {
		document.body.setAttribute("data-sky", sky);
	}

	function isTrustworthyOrigin() {
		const h = location.hostname;
		if (window.isSecureContext) return true;
		if (h === "localhost" || h === "127.0.0.1" || h === "::1") return true;
		return false;
	}

	// Geocoding using Open-Meteo Geocoding API
	async function geocodeCity(city) {
            const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=en&format=json`;
            const res = await fetch(url);
            if (!res.ok) throw new Error("Failed to geocode city");
            const data = await res.json();
            if (!data || !data.results || data.results.length === 0) throw new Error("City not found");
            const item = data.results[0];
            const nameParts = [item.name, item.admin1, item.country].filter(Boolean);
            return { name: nameParts.join(", "), lat: Number(item.latitude), lon: Number(item.longitude) };
    }

	// Reverse geocode (for current location) via Open-Meteo
	async function reverseGeocode(lat, lon) {
            const url = `https://geocoding-api.open-meteo.com/v1/reverse?latitude=${lat}&longitude=${lon}&language=en&format=json`;
            const res = await fetch(url);
            if (!res.ok) throw new Error("Failed to reverse geocode");
            const data = await res.json();
            const item = data && data.results && data.results[0];
            const name = item ? [item.name, item.admin1, item.country].filter(Boolean).join(", ") : "Your location";
            return name;
    }

	// Weather via Open-Meteo
	async function fetchWeather(lat, lon, tz) {
		const unitIsMetric = state.units === Unit.C;
		const tempUnit = unitIsMetric ? "celsius" : "fahrenheit";
		const windUnit = unitIsMetric ? "kmh" : "mph";
		const params = new URLSearchParams({
			latitude: String(lat),
			longitude: String(lon),
			hourly: "relative_humidity_2m,pressure_msl,apparent_temperature,weathercode",
			daily: "weathercode,temperature_2m_max,temperature_2m_min",
			current_weather: "true",
			temperature_unit: tempUnit,
			windspeed_unit: windUnit,
			timezone: tz || "auto",
		});
		const url = `https://api.open-meteo.com/v1/forecast?${params.toString()}`;
		const res = await fetch(url);
		if (!res.ok) throw new Error("Weather service unavailable");
		return res.json();
	}

	function weatherCodeToSky(code) {
		// Simplified mapping
		if ([0].includes(code)) return "clear";
		if ([1, 2, 3].includes(code)) return "clouds";
		if ([51, 53, 55, 61, 63, 65, 80, 81, 82].includes(code)) return "rain";
		if ([71, 73, 75, 77, 85, 86].includes(code)) return "snow";
		if ([95, 96, 99].includes(code)) return "storm";
		return "clouds";
	}

	function iconForCode(code, dayTime = true) {
		const sky = weatherCodeToSky(code);
		const base = skyToIcon(sky);
		return `./assets/img/icons/${base}.svg`;
	}

	function renderCurrent(city, data) {
		const cw = data.current_weather;
		const tz = data.timezone;
		const nowTs = Date.now();
		elements.cityName.textContent = city;
		elements.dateTime.textContent = new Date(nowTs).toLocaleString([], { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
		elements.currentTemp.textContent = `${Math.round(cw.temperature)}°`;
		elements.currentCond.textContent = weatherCodeToSky(cw.weathercode).replace(/\b\w/g, c => c.toUpperCase());
		elements.currentIcon.src = iconForCode(cw.weathercode, true);
		setDynamicBackground(weatherCodeToSky(cw.weathercode));

		// Find nearest hour index for humidity, pressure, feels like
		const hourlyTime = data.hourly.time;
		const idx = nearestIndex(hourlyTime, tz);
		const humidity = data.hourly.relative_humidity_2m[idx];
		const pressure = data.hourly.pressure_msl[idx];
		const feels = data.hourly.apparent_temperature[idx];
		const wind = cw.windspeed;

		elements.humidity.textContent = `${Math.round(humidity)}%`;
		elements.pressure.textContent = `${Math.round(pressure)} hPa`;
		elements.feelsLike.textContent = `${Math.round(feels)}°`;
		elements.wind.textContent = state.units === Unit.C ? `${Math.round(wind)} km/h` : `${Math.round(wind)} mph`;
	}

	function nearestIndex(isoTimes, tz) {
		// Find index of the hour closest to now in the provided timezone
		const now = new Date();
		let minDiff = Number.POSITIVE_INFINITY;
		let minIdx = 0;
		for (let i = 0; i < isoTimes.length; i++) {
			const t = new Date(isoTimes[i]);
			const diff = Math.abs(now.getTime() - t.getTime());
			if (diff < minDiff) { minDiff = diff; minIdx = i; }
		}
		return minIdx;
	}

	function renderForecast(data) {
		const days = data.daily.time;
		const min = data.daily.temperature_2m_min;
		const max = data.daily.temperature_2m_max;
		const codes = data.daily.weathercode;
		elements.forecastList.innerHTML = "";
		const tz = data.timezone;
		const count = Math.min(days.length, 5);
		for (let i = 0; i < count; i++) {
			const dayName = getDayName(days[i], tz);
			const card = document.createElement("div");
			card.className = "forecast-card";
			card.innerHTML = `
				<div class="day">${dayName}</div>
				<img src="${iconForCode(codes[i])}" alt="${codes[i]}" />
				<div class="range">${Math.round(min[i])}° / ${Math.round(max[i])}°</div>
			`;
			elements.forecastList.appendChild(card);
		}
	}

	async function searchCity(city) {
		if (!city) return;
		setLoading(true);
		try {
			const geo = await geocodeCity(city);
			const data = await fetchWeather(geo.lat, geo.lon);
			renderCurrent(geo.name, data);
			renderForecast(data);
			localStorage.setItem(STORAGE_KEYS.lastCity, geo.name);
			state.city = geo.name;
		} catch (err) {
			console.error(err);
			showToast(err.message || "Something went wrong");
		} finally {
			setLoading(false);
		}
	}

	async function searchByLocation() {
		const useIPFallback = async (notice) => {
			try {
				if (notice) showToast(notice);
				const ip = await lookupIPLocation();
				const data = await fetchWeather(ip.lat, ip.lon);
				renderCurrent(ip.city, data);
				renderForecast(data);
				localStorage.setItem(STORAGE_KEYS.lastCity, ip.city);
				state.city = ip.city;
			} catch (e) {
				console.error(e);
				showToast("Unable to resolve your location");
			} finally {
				setLoading(false);
			}
		};

		setLoading(true);
		const canUseGPS = isTrustworthyOrigin() && "geolocation" in navigator;
		if (!canUseGPS) {
			return useIPFallback("Using approximate location (serve over HTTPS or localhost for precise GPS)");
		}

		let settled = false;
		const timer = setTimeout(() => {
			if (settled) return;
			settled = true;
			useIPFallback("GPS timed out; using approximate location");
		}, 9000);

		navigator.geolocation.getCurrentPosition(async (pos) => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			try {
				const { latitude, longitude } = pos.coords;
				const city = await reverseGeocode(latitude, longitude);
				const data = await fetchWeather(latitude, longitude);
				renderCurrent(city, data);
				renderForecast(data);
				localStorage.setItem(STORAGE_KEYS.lastCity, city);
				state.city = city;
			} catch (err) {
				console.error(err);
				return useIPFallback("GPS lookup failed; using approximate location");
			} finally {
				setLoading(false);
			}
		}, () => {
			if (settled) return;
			settled = true;
			clearTimeout(timer);
			return useIPFallback("Location permission denied; using approximate location");
		}, { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 });
	}

	async function lookupIPLocation() {
		// Try ipwho.is first, fallback to ipapi
		try {
			const r = await fetch("https://ipwho.is/");
			const j = await r.json();
			if (j && j.success) {
				return { lat: j.latitude, lon: j.longitude, city: j.city || "Your area" };
			}
			throw new Error("ipwho.is failed");
		} catch (_) {
			const r2 = await fetch("https://ipapi.co/json/");
			const j2 = await r2.json();
			return { lat: j2.latitude, lon: j2.longitude, city: j2.city || "Your area" };
		}
	}

	function initTheme() {
		setTheme(state.theme);
	}

	function initUnits() {
		setUnits(state.units);
	}

	function initEvents() {
		elements.searchForm.addEventListener("submit", (e) => {
			e.preventDefault();
			const city = elements.cityInput.value.trim();
			if (!city) return;
			searchCity(city);
		});
		elements.locateBtn.addEventListener("click", () => searchByLocation());
		elements.themeToggle.addEventListener("click", toggleTheme);
		elements.unitC.addEventListener("click", () => { if (state.units !== Unit.C) { setUnits(Unit.C); if (state.city) searchCity(state.city); } });
		elements.unitF.addEventListener("click", () => { if (state.units !== Unit.F) { setUnits(Unit.F); if (state.city) searchCity(state.city); } });
	}

	async function initLoad() {
		const last = state.city;
		if (last) {
			searchCity(last);
		} else {
			// Attempt location on first load for convenience
			searchByLocation();
		}
	}

	// Boot
	initTheme();
	initUnits();
	initEvents();
	initLoad();

})();


