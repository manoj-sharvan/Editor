/**
 * Country Timezone Configuration
 *
 * Maps each country (locationTypeId: 12) to its IANA timezone identifier.
 *
 * ⚠️  locationId is intentionally excluded — IDs differ across dev / staging / prod.
 *     Lookup is done by trimmed, case-insensitive country name only.
 *
 * Example API response: { "cancelDateTime": "2026-05-25T05:27:10.000Z" }
 * Use `convertToCountryTime(utcDateTime, countryName)` to localise it.
 */

export interface CountryTimezone {
  locationName: string; // canonical name stored in the config
  timezone: string;     // IANA timezone identifier
  utcOffset: string;    // human-readable UTC offset (primary zone)
}

// ─────────────────────────────────────────────────────────────────────────────
// Config — keyed by the exact location_Name value from the DB (after trim).
// Lookup helpers below handle case-insensitive matching automatically.
// ─────────────────────────────────────────────────────────────────────────────
const COUNTRY_TIMEZONES_RAW: Record<string, CountryTimezone> = {
  "India": {
    locationName: "India",
    timezone: "Asia/Kolkata",
    utcOffset: "UTC+05:30",
  },
  "South africa": {
    locationName: "South africa",
    timezone: "Africa/Johannesburg",
    utcOffset: "UTC+02:00",
  },
  "United States": {
    locationName: "United States",
    timezone: "America/New_York",
    utcOffset: "UTC-05:00",
  },
  "United Kingdom": {
    locationName: "United Kingdom",
    timezone: "Europe/London",
    utcOffset: "UTC+00:00",
  },
  "Germany": {
    locationName: "Germany",
    timezone: "Europe/Berlin",
    utcOffset: "UTC+01:00",
  },
  "Montenegro": {
    locationName: "Montenegro",
    timezone: "Europe/Podgorica",
    utcOffset: "UTC+01:00",
  },
  "Virgin Islands (British)": {
    locationName: "Virgin Islands (British)",
    timezone: "America/Tortola",
    utcOffset: "UTC-04:00",
  },
  "Madagascar": {
    locationName: "Madagascar",
    timezone: "Indian/Antananarivo",
    utcOffset: "UTC+03:00",
  },
  "Macau": {
    locationName: "Macau",
    timezone: "Asia/Macau",
    utcOffset: "UTC+08:00",
  },
  "Armenia": {
    locationName: "Armenia",
    timezone: "Asia/Yerevan",
    utcOffset: "UTC+04:00",
  },
  "Republic of Kosovo": {
    locationName: "Republic of Kosovo",
    timezone: "Europe/Belgrade",
    utcOffset: "UTC+01:00",
  },
  "Sri Lanka": {
    locationName: "Sri Lanka",
    timezone: "Asia/Colombo",
    utcOffset: "UTC+05:30",
  },
  "Sierra Leone": {
    locationName: "Sierra Leone",
    timezone: "Africa/Freetown",
    utcOffset: "UTC+00:00",
  },
  "Portugal": {
    locationName: "Portugal",
    timezone: "Europe/Lisbon",
    utcOffset: "UTC+00:00",
  },
  "Indonesia": {
    locationName: "Indonesia",
    timezone: "Asia/Jakarta",
    utcOffset: "UTC+07:00",
  },
  "The Gambia": {
    locationName: "The Gambia",
    timezone: "Africa/Banjul",
    utcOffset: "UTC+00:00",
  },
  "Nigeria": {
    locationName: "Nigeria",
    timezone: "Africa/Lagos",
    utcOffset: "UTC+01:00",
  },
  "South Africa": {
    locationName: "South Africa",
    timezone: "Africa/Johannesburg",
    utcOffset: "UTC+02:00",
  },
  "Federated States of Micronesia": {
    locationName: "Federated States of Micronesia",
    timezone: "Pacific/Pohnpei",
    utcOffset: "UTC+11:00",
  },
  "United Arab Emirates": {
    locationName: "United Arab Emirates",
    timezone: "Asia/Dubai",
    utcOffset: "UTC+04:00",
  },
  "Sudan": {
    locationName: "Sudan",
    timezone: "Africa/Khartoum",
    utcOffset: "UTC+03:00",
  },
  "Niger": {
    locationName: "Niger",
    timezone: "Africa/Niamey",
    utcOffset: "UTC+01:00",
  },
  "Morocco": {
    locationName: "Morocco",
    timezone: "Africa/Casablanca",
    utcOffset: "UTC+01:00",
  },
  "Solomon Islands": {
    locationName: "Solomon Islands",
    timezone: "Pacific/Guadalcanal",
    utcOffset: "UTC+11:00",
  },
  "Poland": {
    locationName: "Poland",
    timezone: "Europe/Warsaw",
    utcOffset: "UTC+01:00",
  },
  "Seychelles": {
    locationName: "Seychelles",
    timezone: "Indian/Mahe",
    utcOffset: "UTC+04:00",
  },
  "Mayotte": {
    locationName: "Mayotte",
    timezone: "Indian/Mayotte",
    utcOffset: "UTC+03:00",
  },
  "Christmas Island": {
    locationName: "Christmas Island",
    timezone: "Indian/Christmas",
    utcOffset: "UTC+07:00",
  },
  "Kenya": {
    locationName: "Kenya",
    timezone: "Africa/Nairobi",
    utcOffset: "UTC+03:00",
  },
  "Curaçao": {
    locationName: "Curaçao",
    timezone: "America/Curacao",
    utcOffset: "UTC-04:00",
  },
  "Marshall Islands": {
    locationName: "Marshall Islands",
    timezone: "Pacific/Majuro",
    utcOffset: "UTC+12:00",
  },
  "Anguilla": {
    locationName: "Anguilla",
    timezone: "America/Anguilla",
    utcOffset: "UTC-04:00",
  },
  "Burkina Faso": {
    locationName: "Burkina Faso",
    timezone: "Africa/Ouagadougou",
    utcOffset: "UTC+00:00",
  },
  "Luxembourg": {
    locationName: "Luxembourg",
    timezone: "Europe/Luxembourg",
    utcOffset: "UTC+01:00",
  },
  "Saint Helena": {
    locationName: "Saint Helena",
    timezone: "Atlantic/St_Helena",
    utcOffset: "UTC+00:00",
  },
  "Canada": {
    locationName: "Canada",
    timezone: "America/Toronto",
    utcOffset: "UTC-05:00",
  },
  "Venezuela": {
    locationName: "Venezuela",
    timezone: "America/Caracas",
    utcOffset: "UTC-04:00",
  },
  "French Southern and Antarctic Lands": {
    locationName: "French Southern and Antarctic Lands",
    timezone: "Indian/Kerguelen",
    utcOffset: "UTC+05:00",
  },
  "Grenada": {
    locationName: "Grenada",
    timezone: "America/Grenada",
    utcOffset: "UTC-04:00",
  },
  "El Salvador": {
    locationName: "El Salvador",
    timezone: "America/El_Salvador",
    utcOffset: "UTC-06:00",
  },
  "Israel": {
    locationName: "Israel",
    timezone: "Asia/Jerusalem",
    utcOffset: "UTC+02:00",
  },
  "Denmark": {
    locationName: "Denmark",
    timezone: "Europe/Copenhagen",
    utcOffset: "UTC+01:00",
  },
  "Italy": {
    locationName: "Italy",
    timezone: "Europe/Rome",
    utcOffset: "UTC+01:00",
  },
  "Saint Pierre and Miquelon": {
    locationName: "Saint Pierre and Miquelon",
    timezone: "America/Miquelon",
    utcOffset: "UTC-03:00",
  },
  "Taiwan": {
    locationName: "Taiwan",
    timezone: "Asia/Taipei",
    utcOffset: "UTC+08:00",
  },
  "South Sudan": {
    locationName: "South Sudan",
    timezone: "Africa/Juba",
    utcOffset: "UTC+03:00",
  },
  "Uganda": {
    locationName: "Uganda",
    timezone: "Africa/Kampala",
    utcOffset: "UTC+03:00",
  },
  "Finland": {
    locationName: "Finland",
    timezone: "Europe/Helsinki",
    utcOffset: "UTC+02:00",
  },
  "Maldives": {
    locationName: "Maldives",
    timezone: "Indian/Maldives",
    utcOffset: "UTC+05:00",
  },
  "Moldova": {
    locationName: "Moldova",
    timezone: "Europe/Chisinau",
    utcOffset: "UTC+02:00",
  },
  "Ukraine": {
    locationName: "Ukraine",
    timezone: "Europe/Kiev",
    utcOffset: "UTC+02:00",
  },
  "Serbia": {
    locationName: "Serbia",
    timezone: "Europe/Belgrade",
    utcOffset: "UTC+01:00",
  },
  "Saint Lucia": {
    locationName: "Saint Lucia",
    timezone: "America/St_Lucia",
    utcOffset: "UTC-04:00",
  },
  "Monaco": {
    locationName: "Monaco",
    timezone: "Europe/Monaco",
    utcOffset: "UTC+01:00",
  },
  "Eritrea": {
    locationName: "Eritrea",
    timezone: "Africa/Asmara",
    utcOffset: "UTC+03:00",
  },
  "Central African Republic": {
    locationName: "Central African Republic",
    timezone: "Africa/Bangui",
    utcOffset: "UTC+01:00",
  },
  "Tajikistan": {
    locationName: "Tajikistan",
    timezone: "Asia/Dushanbe",
    utcOffset: "UTC+05:00",
  },
  "Mexico": {
    locationName: "Mexico",
    timezone: "America/Mexico_City",
    utcOffset: "UTC-06:00",
  },
  "Colombia": {
    locationName: "Colombia",
    timezone: "America/Bogota",
    utcOffset: "UTC-05:00",
  },
  "Bosnia and Herzegovina": {
    locationName: "Bosnia and Herzegovina",
    timezone: "Europe/Sarajevo",
    utcOffset: "UTC+01:00",
  },
  "Isle of Man": {
    locationName: "Isle of Man",
    timezone: "Europe/Isle_of_Man",
    utcOffset: "UTC+00:00",
  },
  "Niue": {
    locationName: "Niue",
    timezone: "Pacific/Niue",
    utcOffset: "UTC-11:00",
  },
  "Liechtenstein": {
    locationName: "Liechtenstein",
    timezone: "Europe/Vaduz",
    utcOffset: "UTC+01:00",
  },
  "Republic of the Congo": {
    locationName: "Republic of the Congo",
    timezone: "Africa/Brazzaville",
    utcOffset: "UTC+01:00",
  },
  "Cambodia": {
    locationName: "Cambodia",
    timezone: "Asia/Phnom_Penh",
    utcOffset: "UTC+07:00",
  },
  "Oman": {
    locationName: "Oman",
    timezone: "Asia/Muscat",
    utcOffset: "UTC+04:00",
  },
  "The Bahamas": {
    locationName: "The Bahamas",
    timezone: "America/Nassau",
    utcOffset: "UTC-05:00",
  },
  "Jamaica": {
    locationName: "Jamaica",
    timezone: "America/Jamaica",
    utcOffset: "UTC-05:00",
  },
  "Cayman Islands": {
    locationName: "Cayman Islands",
    timezone: "America/Cayman",
    utcOffset: "UTC-05:00",
  },
  "Botswana": {
    locationName: "Botswana",
    timezone: "Africa/Gaborone",
    utcOffset: "UTC+02:00",
  },
  "Jersey": {
    locationName: "Jersey",
    timezone: "Europe/Jersey",
    utcOffset: "UTC+00:00",
  },
  "Afghanistan": {
    locationName: "Afghanistan",
    timezone: "Asia/Kabul",
    utcOffset: "UTC+04:30",
  },
  "Holy See": {
    locationName: "Holy See",
    timezone: "Europe/Vatican",
    utcOffset: "UTC+01:00",
  },
  "Brazil": {
    locationName: "Brazil",
    timezone: "America/Sao_Paulo",
    utcOffset: "UTC-03:00",
  },
  "Yemen": {
    locationName: "Yemen",
    timezone: "Asia/Aden",
    utcOffset: "UTC+03:00",
  },
  "Iraq": {
    locationName: "Iraq",
    timezone: "Asia/Baghdad",
    utcOffset: "UTC+03:00",
  },
  "Saint Kitts and Nevis": {
    locationName: "Saint Kitts and Nevis",
    timezone: "America/St_Kitts",
    utcOffset: "UTC-04:00",
  },
  "Ivory Coast": {
    locationName: "Ivory Coast",
    timezone: "Africa/Abidjan",
    utcOffset: "UTC+00:00",
  },
  "Kazakhstan": {
    locationName: "Kazakhstan",
    timezone: "Asia/Almaty",
    utcOffset: "UTC+06:00",
  },
  "Suriname": {
    locationName: "Suriname",
    timezone: "America/Paramaribo",
    utcOffset: "UTC-03:00",
  },
  "Saint Vincent and the Grenadines": {
    locationName: "Saint Vincent and the Grenadines",
    timezone: "America/St_Vincent",
    utcOffset: "UTC-04:00",
  },
  "Greenland": {
    locationName: "Greenland",
    timezone: "America/Godthab",
    utcOffset: "UTC-03:00",
  },
  "Barbados": {
    locationName: "Barbados",
    timezone: "America/Barbados",
    utcOffset: "UTC-04:00",
  },
  "Bhutan": {
    locationName: "Bhutan",
    timezone: "Asia/Thimphu",
    utcOffset: "UTC+06:00",
  },
  "Northern Mariana Islands": {
    locationName: "Northern Mariana Islands",
    timezone: "Pacific/Saipan",
    utcOffset: "UTC+10:00",
  },
  "Republic of Macedonia": {
    locationName: "Republic of Macedonia",
    timezone: "Europe/Skopje",
    utcOffset: "UTC+01:00",
  },
  "San Marino": {
    locationName: "San Marino",
    timezone: "Europe/San_Marino",
    utcOffset: "UTC+01:00",
  },
  "Pitcairn Islands": {
    locationName: "Pitcairn Islands",
    timezone: "Pacific/Pitcairn",
    utcOffset: "UTC-08:00",
  },
  "Pakistan": {
    locationName: "Pakistan",
    timezone: "Asia/Karachi",
    utcOffset: "UTC+05:00",
  },
  "Sweden": {
    locationName: "Sweden",
    timezone: "Europe/Stockholm",
    utcOffset: "UTC+01:00",
  },
  "Saint Barthélemy": {
    locationName: "Saint Barthélemy",
    timezone: "America/St_Barthelemy",
    utcOffset: "UTC-04:00",
  },
  "Uruguay": {
    locationName: "Uruguay",
    timezone: "America/Montevideo",
    utcOffset: "UTC-03:00",
  },
  "Saint Martin": {
    locationName: "Saint Martin",
    timezone: "America/Marigot",
    utcOffset: "UTC-04:00",
  },
  "Cape Verde": {
    locationName: "Cape Verde",
    timezone: "Atlantic/Cape_Verde",
    utcOffset: "UTC-01:00",
  },
  "Lesotho": {
    locationName: "Lesotho",
    timezone: "Africa/Maseru",
    utcOffset: "UTC+02:00",
  },
  "Argentina": {
    locationName: "Argentina",
    timezone: "America/Argentina/Buenos_Aires",
    utcOffset: "UTC-03:00",
  },
  "Jordan": {
    locationName: "Jordan",
    timezone: "Asia/Amman",
    utcOffset: "UTC+02:00",
  },
  "Algeria": {
    locationName: "Algeria",
    timezone: "Africa/Algiers",
    utcOffset: "UTC+01:00",
  },
  "Norfolk Island": {
    locationName: "Norfolk Island",
    timezone: "Pacific/Norfolk",
    utcOffset: "UTC+11:00",
  },
  "Falkland Islands": {
    locationName: "Falkland Islands",
    timezone: "Atlantic/Stanley",
    utcOffset: "UTC-03:00",
  },
  "Mongolia": {
    locationName: "Mongolia",
    timezone: "Asia/Ulaanbaatar",
    utcOffset: "UTC+08:00",
  },
  "Ecuador": {
    locationName: "Ecuador",
    timezone: "America/Guayaquil",
    utcOffset: "UTC-05:00",
  },
  "Nicaragua": {
    locationName: "Nicaragua",
    timezone: "America/Managua",
    utcOffset: "UTC-06:00",
  },
  "Åland Islands": {
    locationName: "Åland Islands",
    timezone: "Europe/Mariehamn",
    utcOffset: "UTC+02:00",
  },
  "Cook Islands": {
    locationName: "Cook Islands",
    timezone: "Pacific/Rarotonga",
    utcOffset: "UTC-10:00",
  },
  "Bulgaria": {
    locationName: "Bulgaria",
    timezone: "Europe/Sofia",
    utcOffset: "UTC+02:00",
  },
  "Democratic Republic of the Congo": {
    locationName: "Democratic Republic of the Congo",
    timezone: "Africa/Kinshasa",
    utcOffset: "UTC+01:00",
  },
  "Dominican Republic": {
    locationName: "Dominican Republic",
    timezone: "America/Santo_Domingo",
    utcOffset: "UTC-04:00",
  },
  "Namibia": {
    locationName: "Namibia",
    timezone: "Africa/Windhoek",
    utcOffset: "UTC+02:00",
  },
  "Uzbekistan": {
    locationName: "Uzbekistan",
    timezone: "Asia/Tashkent",
    utcOffset: "UTC+05:00",
  },
  "Honduras": {
    locationName: "Honduras",
    timezone: "America/Tegucigalpa",
    utcOffset: "UTC-06:00",
  },
  "Haiti": {
    locationName: "Haiti",
    timezone: "America/Port-au-Prince",
    utcOffset: "UTC-05:00",
  },
  "Ethiopia": {
    locationName: "Ethiopia",
    timezone: "Africa/Addis_Ababa",
    utcOffset: "UTC+03:00",
  },
  "Australia": {
    locationName: "Australia",
    timezone: "Australia/Sydney",
    utcOffset: "UTC+10:00",
  },
  "Tanzania": {
    locationName: "Tanzania",
    timezone: "Africa/Dar_es_Salaam",
    utcOffset: "UTC+03:00",
  },
  "Cameroon": {
    locationName: "Cameroon",
    timezone: "Africa/Douala",
    utcOffset: "UTC+01:00",
  },
  "Dominica": {
    locationName: "Dominica",
    timezone: "America/Dominica",
    utcOffset: "UTC-04:00",
  },
  "Peru": {
    locationName: "Peru",
    timezone: "America/Lima",
    utcOffset: "UTC-05:00",
  },
  "Trinidad and Tobago": {
    locationName: "Trinidad and Tobago",
    timezone: "America/Port_of_Spain",
    utcOffset: "UTC-04:00",
  },
  "Nauru": {
    locationName: "Nauru",
    timezone: "Pacific/Nauru",
    utcOffset: "UTC+12:00",
  },
  "Chad": {
    locationName: "Chad",
    timezone: "Africa/Ndjamena",
    utcOffset: "UTC+01:00",
  },
  "Czech Republic": {
    locationName: "Czech Republic",
    timezone: "Europe/Prague",
    utcOffset: "UTC+01:00",
  },
  "Brunei": {
    locationName: "Brunei",
    timezone: "Asia/Brunei",
    utcOffset: "UTC+08:00",
  },
  "Mozambique": {
    locationName: "Mozambique",
    timezone: "Africa/Maputo",
    utcOffset: "UTC+02:00",
  },
  "Albania": {
    locationName: "Albania",
    timezone: "Europe/Tirane",
    utcOffset: "UTC+01:00",
  },
  "Kiribati": {
    locationName: "Kiribati",
    timezone: "Pacific/Tarawa",
    utcOffset: "UTC+12:00",
  },
  "Mauritius": {
    locationName: "Mauritius",
    timezone: "Indian/Mauritius",
    utcOffset: "UTC+04:00",
  },
  "North Korea": {
    locationName: "North Korea",
    timezone: "Asia/Pyongyang",
    utcOffset: "UTC+09:00",
  },
  "Nepal": {
    locationName: "Nepal",
    timezone: "Asia/Kathmandu",
    utcOffset: "UTC+05:45",
  },
  "Gibraltar": {
    locationName: "Gibraltar",
    timezone: "Europe/Gibraltar",
    utcOffset: "UTC+01:00",
  },
  "Myanmar": {
    locationName: "Myanmar",
    timezone: "Asia/Rangoon",
    utcOffset: "UTC+06:30",
  },
  "Saudi Arabia": {
    locationName: "Saudi Arabia",
    timezone: "Asia/Riyadh",
    utcOffset: "UTC+03:00",
  },
  "French Guiana": {
    locationName: "French Guiana",
    timezone: "America/Cayenne",
    utcOffset: "UTC-03:00",
  },
  "United States Minor Outlying Islands": {
    locationName: "United States Minor Outlying Islands",
    timezone: "Pacific/Wake",
    utcOffset: "UTC+12:00",
  },
  "China": {
    locationName: "China",
    timezone: "Asia/Shanghai",
    utcOffset: "UTC+08:00",
  },
  "Tonga": {
    locationName: "Tonga",
    timezone: "Pacific/Tongatapu",
    utcOffset: "UTC+13:00",
  },
  "Antigua and Barbuda": {
    locationName: "Antigua and Barbuda",
    timezone: "America/Antigua",
    utcOffset: "UTC-04:00",
  },
  "Bolivia": {
    locationName: "Bolivia",
    timezone: "America/La_Paz",
    utcOffset: "UTC-04:00",
  },
  "Qatar": {
    locationName: "Qatar",
    timezone: "Asia/Qatar",
    utcOffset: "UTC+03:00",
  },
  "Egypt": {
    locationName: "Egypt",
    timezone: "Africa/Cairo",
    utcOffset: "UTC+02:00",
  },
  "Romania": {
    locationName: "Romania",
    timezone: "Europe/Bucharest",
    utcOffset: "UTC+02:00",
  },
  "Singapore": {
    locationName: "Singapore",
    timezone: "Asia/Singapore",
    utcOffset: "UTC+08:00",
  },
  "Martinique": {
    locationName: "Martinique",
    timezone: "America/Martinique",
    utcOffset: "UTC-04:00",
  },
  "Lebanon": {
    locationName: "Lebanon",
    timezone: "Asia/Beirut",
    utcOffset: "UTC+02:00",
  },
  "Japan": {
    locationName: "Japan",
    timezone: "Asia/Tokyo",
    utcOffset: "UTC+09:00",
  },
  "Fiji": {
    locationName: "Fiji",
    timezone: "Pacific/Fiji",
    utcOffset: "UTC+12:00",
  },
  "Belarus": {
    locationName: "Belarus",
    timezone: "Europe/Minsk",
    utcOffset: "UTC+03:00",
  },
  "Estonia": {
    locationName: "Estonia",
    timezone: "Europe/Tallinn",
    utcOffset: "UTC+02:00",
  },
  "Paraguay": {
    locationName: "Paraguay",
    timezone: "America/Asuncion",
    utcOffset: "UTC-04:00",
  },
  "Aruba": {
    locationName: "Aruba",
    timezone: "America/Aruba",
    utcOffset: "UTC-04:00",
  },
  "Bermuda": {
    locationName: "Bermuda",
    timezone: "Atlantic/Bermuda",
    utcOffset: "UTC-04:00",
  },
  "Ghana": {
    locationName: "Ghana",
    timezone: "Africa/Accra",
    utcOffset: "UTC+00:00",
  },
  "Syria": {
    locationName: "Syria",
    timezone: "Asia/Damascus",
    utcOffset: "UTC+02:00",
  },
  "Libya": {
    locationName: "Libya",
    timezone: "Africa/Tripoli",
    utcOffset: "UTC+02:00",
  },
  "Belgium": {
    locationName: "Belgium",
    timezone: "Europe/Brussels",
    utcOffset: "UTC+01:00",
  },
  "American Samoa": {
    locationName: "American Samoa",
    timezone: "Pacific/Pago_Pago",
    utcOffset: "UTC-11:00",
  },
  "Malaysia": {
    locationName: "Malaysia",
    timezone: "Asia/Kuala_Lumpur",
    utcOffset: "UTC+08:00",
  },
  "Tuvalu": {
    locationName: "Tuvalu",
    timezone: "Pacific/Funafuti",
    utcOffset: "UTC+12:00",
  },
  "Andorra": {
    locationName: "Andorra",
    timezone: "Europe/Andorra",
    utcOffset: "UTC+01:00",
  },
  "São Tomé and Príncipe": {
    locationName: "São Tomé and Príncipe",
    timezone: "Africa/Sao_Tome",
    utcOffset: "UTC+00:00",
  },
  "Puerto Rico": {
    locationName: "Puerto Rico",
    timezone: "America/Puerto_Rico",
    utcOffset: "UTC-04:00",
  },
  "Palestine": {
    locationName: "Palestine",
    timezone: "Asia/Gaza",
    utcOffset: "UTC+02:00",
  },
  "Mauritania": {
    locationName: "Mauritania",
    timezone: "Africa/Nouakchott",
    utcOffset: "UTC+00:00",
  },
  "Hungary": {
    locationName: "Hungary",
    timezone: "Europe/Budapest",
    utcOffset: "UTC+01:00",
  },
  "Vietnam": {
    locationName: "Vietnam",
    timezone: "Asia/Ho_Chi_Minh",
    utcOffset: "UTC+07:00",
  },
  "Austria": {
    locationName: "Austria",
    timezone: "Europe/Vienna",
    utcOffset: "UTC+01:00",
  },
  "Guam": {
    locationName: "Guam",
    timezone: "Pacific/Guam",
    utcOffset: "UTC+10:00",
  },
  "Vanuatu": {
    locationName: "Vanuatu",
    timezone: "Pacific/Efate",
    utcOffset: "UTC+11:00",
  },
  "Benin": {
    locationName: "Benin",
    timezone: "Africa/Porto-Novo",
    utcOffset: "UTC+01:00",
  },
  "Montserrat": {
    locationName: "Montserrat",
    timezone: "America/Montserrat",
    utcOffset: "UTC-04:00",
  },
  "Greece": {
    locationName: "Greece",
    timezone: "Europe/Athens",
    utcOffset: "UTC+02:00",
  },
  "South Georgia": {
    locationName: "South Georgia",
    timezone: "Atlantic/South_Georgia",
    utcOffset: "UTC-02:00",
  },
  "Lithuania": {
    locationName: "Lithuania",
    timezone: "Europe/Vilnius",
    utcOffset: "UTC+02:00",
  },
  "Liberia": {
    locationName: "Liberia",
    timezone: "Africa/Monrovia",
    utcOffset: "UTC+00:00",
  },
  "Panama": {
    locationName: "Panama",
    timezone: "America/Panama",
    utcOffset: "UTC-05:00",
  },
  "Chile": {
    locationName: "Chile",
    timezone: "America/Santiago",
    utcOffset: "UTC-04:00",
  },
  "Western Sahara": {
    locationName: "Western Sahara",
    timezone: "Africa/El_Aaiun",
    utcOffset: "UTC+01:00",
  },
  "Angola": {
    locationName: "Angola",
    timezone: "Africa/Luanda",
    utcOffset: "UTC+01:00",
  },
  "Réunion": {
    locationName: "Réunion",
    timezone: "Indian/Reunion",
    utcOffset: "UTC+04:00",
  },
  "Gabon": {
    locationName: "Gabon",
    timezone: "Africa/Libreville",
    utcOffset: "UTC+01:00",
  },
  "Malawi": {
    locationName: "Malawi",
    timezone: "Africa/Blantyre",
    utcOffset: "UTC+02:00",
  },
  "Malta": {
    locationName: "Malta",
    timezone: "Europe/Malta",
    utcOffset: "UTC+01:00",
  },
  "Svalbard and Jan Mayen": {
    locationName: "Svalbard and Jan Mayen",
    timezone: "Arctic/Longyearbyen",
    utcOffset: "UTC+01:00",
  },
  "Rwanda": {
    locationName: "Rwanda",
    timezone: "Africa/Kigali",
    utcOffset: "UTC+02:00",
  },
  "Iran": {
    locationName: "Iran",
    timezone: "Asia/Tehran",
    utcOffset: "UTC+03:30",
  },
  "Russia": {
    locationName: "Russia",
    timezone: "Europe/Moscow",
    utcOffset: "UTC+03:00",
  },
  "Guernsey": {
    locationName: "Guernsey",
    timezone: "Europe/Guernsey",
    utcOffset: "UTC+00:00",
  },
  "Djibouti": {
    locationName: "Djibouti",
    timezone: "Africa/Djibouti",
    utcOffset: "UTC+03:00",
  },
  "Spain": {
    locationName: "Spain",
    timezone: "Europe/Madrid",
    utcOffset: "UTC+01:00",
  },
  "Belize": {
    locationName: "Belize",
    timezone: "America/Belize",
    utcOffset: "UTC-06:00",
  },
  "Switzerland": {
    locationName: "Switzerland",
    timezone: "Europe/Zurich",
    utcOffset: "UTC+01:00",
  },
  "Republic of Ireland": {
    locationName: "Republic of Ireland",
    timezone: "Europe/Dublin",
    utcOffset: "UTC+00:00",
  },
  "South Korea": {
    locationName: "South Korea",
    timezone: "Asia/Seoul",
    utcOffset: "UTC+09:00",
  },
  "Croatia": {
    locationName: "Croatia",
    timezone: "Europe/Zagreb",
    utcOffset: "UTC+01:00",
  },
  "Wallis and Futuna": {
    locationName: "Wallis and Futuna",
    timezone: "Pacific/Wallis",
    utcOffset: "UTC+12:00",
  },
  "Senegal": {
    locationName: "Senegal",
    timezone: "Africa/Dakar",
    utcOffset: "UTC+00:00",
  },
  "Azerbaijan": {
    locationName: "Azerbaijan",
    timezone: "Asia/Baku",
    utcOffset: "UTC+04:00",
  },
  "Togo": {
    locationName: "Togo",
    timezone: "Africa/Lome",
    utcOffset: "UTC+00:00",
  },
  "Norway": {
    locationName: "Norway",
    timezone: "Europe/Oslo",
    utcOffset: "UTC+01:00",
  },
  "Zambia": {
    locationName: "Zambia",
    timezone: "Africa/Lusaka",
    utcOffset: "UTC+02:00",
  },
  "Antarctica": {
    locationName: "Antarctica",
    timezone: "Antarctica/McMurdo",
    utcOffset: "UTC+12:00",
  },
  "Guinea-Bissau": {
    locationName: "Guinea-Bissau",
    timezone: "Africa/Bissau",
    utcOffset: "UTC+00:00",
  },
  "Bonaire": {
    locationName: "Bonaire",
    timezone: "America/Kralendijk",
    utcOffset: "UTC-04:00",
  },
  "Slovenia": {
    locationName: "Slovenia",
    timezone: "Europe/Ljubljana",
    utcOffset: "UTC+01:00",
  },
  "Turkey": {
    locationName: "Turkey",
    timezone: "Europe/Istanbul",
    utcOffset: "UTC+03:00",
  },
  "Kyrgyzstan": {
    locationName: "Kyrgyzstan",
    timezone: "Asia/Bishkek",
    utcOffset: "UTC+06:00",
  },
  "Kuwait": {
    locationName: "Kuwait",
    timezone: "Asia/Kuwait",
    utcOffset: "UTC+03:00",
  },
  "Cocos (Keeling) Islands": {
    locationName: "Cocos (Keeling) Islands",
    timezone: "Indian/Cocos",
    utcOffset: "UTC+06:30",
  },
  "Netherlands": {
    locationName: "Netherlands",
    timezone: "Europe/Amsterdam",
    utcOffset: "UTC+01:00",
  },
  "Guyana": {
    locationName: "Guyana",
    timezone: "America/Guyana",
    utcOffset: "UTC-04:00",
  },
  "Zimbabwe": {
    locationName: "Zimbabwe",
    timezone: "Africa/Harare",
    utcOffset: "UTC+02:00",
  },
  "Swaziland": {
    locationName: "Swaziland",
    timezone: "Africa/Mbabane",
    utcOffset: "UTC+02:00",
  },
  "Hong Kong": {
    locationName: "Hong Kong",
    timezone: "Asia/Hong_Kong",
    utcOffset: "UTC+08:00",
  },
  "Sint Maarten": {
    locationName: "Sint Maarten",
    timezone: "America/Lower_Princes",
    utcOffset: "UTC-04:00",
  },
  "Faroe Islands": {
    locationName: "Faroe Islands",
    timezone: "Atlantic/Faroe",
    utcOffset: "UTC+00:00",
  },
  "Cyprus": {
    locationName: "Cyprus",
    timezone: "Asia/Nicosia",
    utcOffset: "UTC+02:00",
  },
  "Palau": {
    locationName: "Palau",
    timezone: "Pacific/Palau",
    utcOffset: "UTC+09:00",
  },
  "French Polynesia": {
    locationName: "French Polynesia",
    timezone: "Pacific/Tahiti",
    utcOffset: "UTC-10:00",
  },
  "New Zealand": {
    locationName: "New Zealand",
    timezone: "Pacific/Auckland",
    utcOffset: "UTC+12:00",
  },
  "Heard Island and McDonald Islands": {
    locationName: "Heard Island and McDonald Islands",
    timezone: "Indian/Kerguelen",
    utcOffset: "UTC+05:00",
  },
  "Bouvet Island": {
    locationName: "Bouvet Island",
    timezone: "Antarctica/Troll",
    utcOffset: "UTC+00:00",
  },
  "Thailand": {
    locationName: "Thailand",
    timezone: "Asia/Bangkok",
    utcOffset: "UTC+07:00",
  },
  "Mali": {
    locationName: "Mali",
    timezone: "Africa/Bamako",
    utcOffset: "UTC+00:00",
  },
  "East Timor": {
    locationName: "East Timor",
    timezone: "Asia/Dili",
    utcOffset: "UTC+09:00",
  },
  "Laos": {
    locationName: "Laos",
    timezone: "Asia/Vientiane",
    utcOffset: "UTC+07:00",
  },
  "Cuba": {
    locationName: "Cuba",
    timezone: "America/Havana",
    utcOffset: "UTC-05:00",
  },
  "Virgin Islands (U.S.)": {
    locationName: "Virgin Islands (U.S.)",
    timezone: "America/St_Thomas",
    utcOffset: "UTC-04:00",
  },
  "Guatemala": {
    locationName: "Guatemala",
    timezone: "America/Guatemala",
    utcOffset: "UTC-06:00",
  },
  "Comoros": {
    locationName: "Comoros",
    timezone: "Indian/Comoro",
    utcOffset: "UTC+03:00",
  },
  "Turkmenistan": {
    locationName: "Turkmenistan",
    timezone: "Asia/Ashgabat",
    utcOffset: "UTC+05:00",
  },
  "Guinea": {
    locationName: "Guinea",
    timezone: "Africa/Conakry",
    utcOffset: "UTC+00:00",
  },
  "Burundi": {
    locationName: "Burundi",
    timezone: "Africa/Bujumbura",
    utcOffset: "UTC+02:00",
  },
  "Slovakia": {
    locationName: "Slovakia",
    timezone: "Europe/Bratislava",
    utcOffset: "UTC+01:00",
  },
  "Tunisia": {
    locationName: "Tunisia",
    timezone: "Africa/Tunis",
    utcOffset: "UTC+01:00",
  },
  "Iceland": {
    locationName: "Iceland",
    timezone: "Atlantic/Reykjavik",
    utcOffset: "UTC+00:00",
  },
  "Somalia": {
    locationName: "Somalia",
    timezone: "Africa/Mogadishu",
    utcOffset: "UTC+03:00",
  },
  "New Caledonia": {
    locationName: "New Caledonia",
    timezone: "Pacific/Noumea",
    utcOffset: "UTC+11:00",
  },
  "Turks and Caicos Islands": {
    locationName: "Turks and Caicos Islands",
    timezone: "America/Grand_Turk",
    utcOffset: "UTC-05:00",
  },
  "Bangladesh": {
    locationName: "Bangladesh",
    timezone: "Asia/Dhaka",
    utcOffset: "UTC+06:00",
  },
  "Samoa": {
    locationName: "Samoa",
    timezone: "Pacific/Apia",
    utcOffset: "UTC+13:00",
  },
  "Latvia": {
    locationName: "Latvia",
    timezone: "Europe/Riga",
    utcOffset: "UTC+02:00",
  },
  "Philippines": {
    locationName: "Philippines",
    timezone: "Asia/Manila",
    utcOffset: "UTC+08:00",
  },
  "Tokelau": {
    locationName: "Tokelau",
    timezone: "Pacific/Fakaofo",
    utcOffset: "UTC+13:00",
  },
  "Costa Rica": {
    locationName: "Costa Rica",
    timezone: "America/Costa_Rica",
    utcOffset: "UTC-06:00",
  },
  "Georgia": {
    locationName: "Georgia",
    timezone: "Asia/Tbilisi",
    utcOffset: "UTC+04:00",
  },
  "Papua New Guinea": {
    locationName: "Papua New Guinea",
    timezone: "Pacific/Port_Moresby",
    utcOffset: "UTC+10:00",
  },
  "British Indian Ocean Territory": {
    locationName: "British Indian Ocean Territory",
    timezone: "Indian/Chagos",
    utcOffset: "UTC+06:00",
  },
  "France": {
    locationName: "France",
    timezone: "Europe/Paris",
    utcOffset: "UTC+01:00",
  },
  "Bahrain": {
    locationName: "Bahrain",
    timezone: "Asia/Bahrain",
    utcOffset: "UTC+03:00",
  },
  "Equatorial Guinea": {
    locationName: "Equatorial Guinea",
    timezone: "Africa/Malabo",
    utcOffset: "UTC+01:00",
  },
  "Guadeloupe": {
    locationName: "Guadeloupe",
    timezone: "America/Guadeloupe",
    utcOffset: "UTC-04:00",
  },
};

// ─────────────────────────────────────────────────────────────────────────────
// Internal normalised lookup map  (built once at module load)
//
// Strategy:
//   1. Each entry's locationName is trimmed then lowercased → becomes the map key
//   2. Lookup input is also trimmed + lowercased before the === comparison
//   3. Map.get() uses strict ===, so the comparison is always exact after normalisation
//
// This means "India", "  india  ", "INDIA", " India" all resolve correctly
// without ever doing a loose or partial match.
// ─────────────────────────────────────────────────────────────────────────────
const _normalisedMap = new Map<string, CountryTimezone>(
  Object.values(COUNTRY_TIMEZONES_RAW).map((entry) => [
    entry.locationName.trim().toLowerCase(), // normalised key
    entry,
  ])
);

// ─────────────────────────────────────────────────────────────────────────────
// Core lookup
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Looks up a country by name.
 *
 * Steps performed internally:
 *   rawCountryName.trim()        → removes leading / trailing whitespace
 *   .toLowerCase()               → normalises casing
 *   Map.get() with strict ===    → exact match against pre-normalised keys
 *
 * @param rawCountryName - country name exactly as received from the API / DB
 * @returns CountryTimezone entry, or undefined if not found
 */
export function findCountryTimezone(
  rawCountryName: string | null | undefined
): CountryTimezone | undefined {
  if (!rawCountryName) return undefined;

  const normalised = rawCountryName.trim().toLowerCase();
  return _normalisedMap.get(normalised); // strict === inside Map.get
}

// ─────────────────────────────────────────────────────────────────────────────
// Public helpers
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Converts a UTC ISO datetime string to the user's local time based on their
 * registered country name.
 *
 * @param utcDateTime  - ISO 8601 UTC string  e.g. "2026-05-25T05:27:10.000Z"
 * @param countryName  - country name from user profile  e.g. "India"
 * @param locale       - BCP 47 locale for formatting (default "en-US")
 * @returns  Formatted local datetime string, or the original UTC string if not found
 *
 * @example
 * convertToCountryTime("2026-05-25T05:27:10.000Z", "India")
 * // → "25/05/2026, 10.57 AM"   (IST = UTC+05:30)
 *
 * convertToCountryTime("2026-05-25T05:27:10.000Z", "  india  ")
 * // → "25/05/2026, 10.57 AM"   ← trim handled
 *
 * convertToCountryTime("2026-05-25T05:27:10.000Z", "INDIA")
 * // → "25/05/2026, 10.57 AM"   ← case handled
 *
 * convertToCountryTime(1716614830000, "India")
 * // → "25/05/2026, 10.57 AM"   ← number handled
 */
export function convertToCountryTime(
  utcDateTime: string | number | Date,
  countryName: string | null | undefined,
  _locale: string = "en-GB",
  includeTime: boolean = true
): string {
  if (!utcDateTime) return "-";
  const config = findCountryTimezone(countryName);

  if (!config) {
    console.warn(
      `[countryTimezoneConfig] No timezone found for: "${countryName}". Falling back to UTC.`
    );
    // Use safeParseDate to ensure we can format the fallback even without config
    const fallbackDate = safeParseDate(utcDateTime);
    if (fallbackDate && !isNaN(fallbackDate.getTime())) {
      return new Intl.DateTimeFormat("en-GB", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        ...(includeTime && {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        }),
      }).format(fallbackDate).replace(":", ".").toUpperCase();
    }
    return String(utcDateTime);
  }

  const date = safeParseDate(utcDateTime);
  if (!date || isNaN(date.getTime())) return String(utcDateTime);

  // Force DD/MM/YYYY format using en-GB
  const formatted = new Intl.DateTimeFormat("en-GB", {
    timeZone: config.timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    ...(includeTime && {
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
  }).format(date);

  // Convert "DD/MM/YYYY, HH:MM am" to "DD/MM/YYYY, HH.MM AM"
  return includeTime ? formatted.replace(":", ".").toUpperCase() : formatted;
}

/**
 * Returns the IANA timezone string for a country name.
 * Trims + case-insensitive. Returns "UTC" when not found.
 *
 * @example
 * getTimezoneByCountry("japan")    // → "Asia/Tokyo"
 * getTimezoneByCountry("  JAPAN ") // → "Asia/Tokyo"
 */
export function getTimezoneByCountry(
  countryName: string | null | undefined
): string {
  return findCountryTimezone(countryName)?.timezone ?? "UTC";
}

/**
 * Safely parses a date string or number into a Date object.
 * Handles custom API format: "DD-MM-YYYY HH:MM AM/PM (UTC)"
 */
export function safeParseDate(dateValue: string | number | Date | null | undefined): Date | null {
  if (!dateValue) return null;
  if (dateValue instanceof Date) return isNaN(dateValue.getTime()) ? null : dateValue;
  if (typeof dateValue === 'number') {
    const d = new Date(dateValue);
    return isNaN(d.getTime()) ? null : d;
  }

  // Handle custom API format: "04-05-2026 06:00 AM (UTC)" (DD-MM-YYYY)
  const match = dateValue.match(/^(\d{2})-(\d{2})-(\d{4})\s+(\d{1,2}):(\d{2})\s+(AM|PM)\s+\(UTC\)$/i);
  if (match) {
    const [_, day, month, year, hour, minute, ampm] = match;
    let h = parseInt(hour);
    if (ampm.toUpperCase() === 'PM' && h < 12) h += 12;
    if (ampm.toUpperCase() === 'AM' && h === 12) h = 0;
    const isoStr = `${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}T${h.toString().padStart(2, '0')}:${minute.padStart(2, '0')}:00Z`;
    const d = new Date(isoStr);
    if (!isNaN(d.getTime())) return d;
  }

  // Handle DD-MM-YYYY or DD/MM/YYYY (without time)
  const dateOnlyMatch = dateValue.match(/^(\d{2})[-/](\d{2})[-/](\d{4})$/);
  if (dateOnlyMatch) {
    const [_, day, month, year] = dateOnlyMatch;
    // We treat this as local date or UTC? Usually billing dates are better handled as midnight UTC or local.
    // However, to be consistent with how we might display them, let's try to avoid the MM/DD vs DD/MM ambiguity.
    // If it's DD/MM/YYYY, we should construct it manually.
    const d = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
    if (!isNaN(d.getTime())) return d;
  }

  const fallback = new Date(dateValue);
  return isNaN(fallback.getTime()) ? null : fallback;
}

// ─────────────────────────────────────────────────────────────────────────────
// Usage Examples
// ─────────────────────────────────────────────────────────────────────────────
//
// import { convertToCountryTime, getTimezoneByCountry, findCountryTimezone }
//   from "./countryTimezoneConfig";
//
// const apiResponse = { cancelDateTime: "2026-05-25T05:27:10.000Z" };
// const userCountry = currentUser.registeredCountry; // raw value straight from DB
//
// // 1. Format to local time string (handles trim + case automatically):
// convertToCountryTime(apiResponse.cancelDateTime, userCountry);
// convertToCountryTime(apiResponse.cancelDateTime, "  india  "); // ✅ trim
// convertToCountryTime(apiResponse.cancelDateTime, "INDIA");     // ✅ case
// convertToCountryTime(apiResponse.cancelDateTime, "India");     // ✅ exact
//
// // 2. Get IANA timezone identifier (for day.js / date-fns-tz / moment):
// const tz = getTimezoneByCountry(userCountry); // e.g. "Asia/Kolkata"
//
// // 3. With day.js + timezone plugin:
// import dayjs from "dayjs";
// import utc from "dayjs/plugin/utc";
// import timezone from "dayjs/plugin/timezone";
// dayjs.extend(utc);
// dayjs.extend(timezone);
// dayjs(apiResponse.cancelDateTime).tz(tz).format("YYYY-MM-DD HH:mm:ss");
// // → "2026-05-25 10:57:10"