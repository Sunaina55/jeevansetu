const STATE_CODE_MAP = {
  'andhra pradesh': 'ANP',
  'arunachal pradesh': 'ARP',
  assam: 'ASM',
  bihar: 'BIH',
  chhattisgarh: 'CHG',
  goa: 'GOA',
  gujarat: 'GUJ',
  haryana: 'HAR',
  'himachal pradesh': 'HMP',
  jharkhand: 'JHK',
  karnataka: 'KAR',
  kerala: 'KER',
  'madhya pradesh': 'MPD',
  maharashtra: 'MAH',
  manipur: 'MNP',
  meghalaya: 'MGL',
  mizoram: 'MIZ',
  nagaland: 'NGL',
  odisha: 'ODI',
  punjab: 'PNB',
  rajasthan: 'RAJ',
  sikkim: 'SIK',
  'tamil nadu': 'TND',
  telangana: 'TEL',
  tripura: 'TRP',
  'uttar pradesh': 'UPR',
  uttarakhand: 'UTK',
  'west bengal': 'WBL',
  'andaman and nicobar islands': 'ANI',
  chandigarh: 'CHD',
  'dadra and nagar haveli and daman and diu': 'DNH',
  delhi: 'DEL',
  'jammu and kashmir': 'JMK',
  ladakh: 'LDK',
  lakshadweep: 'LKD',
  puducherry: 'PUD',
};

const INDIAN_STATES = [
  'Andhra Pradesh',
  'Arunachal Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Goa',
  'Gujarat',
  'Haryana',
  'Himachal Pradesh',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Manipur',
  'Meghalaya',
  'Mizoram',
  'Nagaland',
  'Odisha',
  'Punjab',
  'Rajasthan',
  'Sikkim',
  'Tamil Nadu',
  'Telangana',
  'Tripura',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
  'Andaman and Nicobar Islands',
  'Chandigarh',
  'Dadra and Nagar Haveli and Daman and Diu',
  'Delhi',
  'Jammu and Kashmir',
  'Ladakh',
  'Lakshadweep',
  'Puducherry',
];

function getStateCode(stateName) {
  const cleaned = String(stateName || '').trim().toLowerCase();
  if (STATE_CODE_MAP[cleaned]) {
    return STATE_CODE_MAP[cleaned];
  }
  const letters = cleaned.replace(/[^a-z]/g, '').toUpperCase();
  return (letters.slice(0, 3) || 'IND').padEnd(3, 'X');
}

function formatUniqueHospitalId(stateCode, counter) {
  const code = String(stateCode || 'IND').trim().toUpperCase().slice(0, 3);
  const seq = String(Math.max(1, Number(counter) || 1)).padStart(4, '0');
  return `JS-HOSP-${code}-${seq}`;
}

module.exports = {
  INDIAN_STATES,
  STATE_CODE_MAP,
  getStateCode,
  formatUniqueHospitalId,
};
