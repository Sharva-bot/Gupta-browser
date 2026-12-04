// Pure calculator engine: a small safe expression parser plus unit
// conversion tables. No DOM, no Electron, no eval — safe to unit-test in Node
// and to import from the calculator page as an ES module.

export class CalculatorError extends Error {}

const CONSTANTS = Object.freeze({
  pi: Math.PI,
  'π': Math.PI,
  tau: Math.PI * 2,
  e: Math.E,
});

const FUNCTIONS = new Set([
  'sin', 'cos', 'tan', 'asin', 'acos', 'atan',
  'sinh', 'cosh', 'tanh',
  'log', 'ln', 'log2', 'sqrt', 'abs', 'exp',
  'floor', 'ceil', 'round',
]);

function tokenize(source) {
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) { i += 1; continue; }
    if (/[0-9.]/.test(ch)) {
      const match = /^(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?/.exec(source.slice(i));
      if (!match) throw new CalculatorError('malformed number');
      tokens.push({ type: 'number', value: Number(match[0]) });
      i += match[0].length;
      continue;
    }
    if (/[A-Za-zπ]/.test(ch)) {
      const match = /^(?:[A-Za-z]+|π)/.exec(source.slice(i));
      tokens.push({ type: 'name', value: match[0] });
      i += match[0].length;
      continue;
    }
    if ('+-*/^()!%'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new CalculatorError(`unexpected character ${ch}`);
  }
  return tokens;
}

function factorial(value) {
  if (!Number.isInteger(value) || value < 0) throw new CalculatorError('factorial needs a non-negative integer');
  if (value > 170) return Infinity;
  let result = 1;
  for (let i = 2; i <= value; i += 1) result *= i;
  return result;
}

function applyFunction(name, value, angleMode) {
  const degrees = angleMode === 'deg';
  const toRadians = degrees ? Math.PI / 180 : 1;
  const fromRadians = degrees ? 180 / Math.PI : 1;
  switch (name) {
    case 'sin': return Math.sin(value * toRadians);
    case 'cos': return Math.cos(value * toRadians);
    case 'tan': return Math.tan(value * toRadians);
    case 'asin': return Math.asin(value) * fromRadians;
    case 'acos': return Math.acos(value) * fromRadians;
    case 'atan': return Math.atan(value) * fromRadians;
    case 'sinh': return Math.sinh(value);
    case 'cosh': return Math.cosh(value);
    case 'tanh': return Math.tanh(value);
    case 'log': return Math.log10(value);
    case 'ln': return Math.log(value);
    case 'log2': return Math.log2(value);
    case 'sqrt': return Math.sqrt(value);
    case 'abs': return Math.abs(value);
    case 'exp': return Math.exp(value);
    case 'floor': return Math.floor(value);
    case 'ceil': return Math.ceil(value);
    case 'round': return Math.round(value);
    default: throw new CalculatorError(`unknown function ${name}`);
  }
}

function parse(tokens, angleMode) {
  let pos = 0;
  const peek = () => tokens[pos];
  const take = () => tokens[pos++];
  const expectClose = () => {
    const token = take();
    if (!token || token.type !== 'op' || token.value !== ')') throw new CalculatorError('missing )');
  };

  function expression() {
    let value = term();
    for (;;) {
      const token = peek();
      if (token?.type === 'op' && (token.value === '+' || token.value === '-')) {
        take();
        const right = term();
        value = token.value === '+' ? value + right : value - right;
      } else {
        return value;
      }
    }
  }

  function term() {
    let value = unary();
    for (;;) {
      const token = peek();
      if (token?.type === 'op' && (token.value === '*' || token.value === '/')) {
        take();
        const right = unary();
        value = token.value === '*' ? value * right : value / right;
      } else if (token && (token.type === 'number' || token.type === 'name'
        || (token.type === 'op' && token.value === '('))) {
        // Implicit multiplication: 2π, 3(4+1), 2sin(30).
        value *= unary();
      } else {
        return value;
      }
    }
  }

  function unary() {
    const token = peek();
    if (token?.type === 'op' && (token.value === '+' || token.value === '-')) {
      take();
      const value = unary();
      return token.value === '-' ? -value : value;
    }
    return power();
  }

  function power() {
    const base = postfix();
    const token = peek();
    if (token?.type === 'op' && token.value === '^') {
      take();
      return Math.pow(base, unary());
    }
    return base;
  }

  function postfix() {
    let value = primary();
    for (;;) {
      const token = peek();
      if (token?.type === 'op' && token.value === '!') {
        take();
        value = factorial(value);
      } else if (token?.type === 'op' && token.value === '%') {
        take();
        value /= 100;
      } else {
        return value;
      }
    }
  }

  function primary() {
    const token = take();
    if (!token) throw new CalculatorError('unexpected end of expression');
    if (token.type === 'number') return token.value;
    if (token.type === 'op' && token.value === '(') {
      const value = expression();
      expectClose();
      return value;
    }
    if (token.type === 'name') {
      const name = token.value.toLowerCase();
      if (Object.hasOwn(CONSTANTS, name)) return CONSTANTS[name];
      if (FUNCTIONS.has(name)) {
        const open = take();
        if (!open || open.type !== 'op' || open.value !== '(') {
          throw new CalculatorError(`${name} needs parentheses`);
        }
        const argument = expression();
        expectClose();
        return applyFunction(name, argument, angleMode);
      }
      throw new CalculatorError(`unknown name ${token.value}`);
    }
    throw new CalculatorError('unexpected token');
  }

  const result = expression();
  if (pos < tokens.length) throw new CalculatorError('trailing input');
  return result;
}

/** Evaluate a calculator expression. Throws CalculatorError on bad input. */
export function evaluate(source, { angleMode = 'deg' } = {}) {
  const text = String(source ?? '').trim();
  if (!text) throw new CalculatorError('empty expression');
  const value = parse(tokenize(text), angleMode === 'rad' ? 'rad' : 'deg');
  if (typeof value !== 'number' || Number.isNaN(value)) throw new CalculatorError('not a number');
  return value;
}

const factorUnit = (id, symbol, name, factor) => Object.freeze({ id, symbol, name, factor });
const affineUnit = (id, symbol, name, toBase, fromBase) => Object.freeze({ id, symbol, name, toBase, fromBase });

export const UNIT_CATEGORIES = Object.freeze([
  {
    id: 'length', name: 'Length / height', defaultFrom: 'm', defaultTo: 'cm',
    units: [
      factorUnit('m', 'm', 'Meter', 1),
      factorUnit('km', 'km', 'Kilometer', 1000),
      factorUnit('cm', 'cm', 'Centimeter', 0.01),
      factorUnit('mm', 'mm', 'Millimeter', 0.001),
      factorUnit('um', 'µm', 'Micrometer', 1e-6),
      factorUnit('nm', 'nm', 'Nanometer', 1e-9),
      factorUnit('mi', 'mi', 'Mile', 1609.344),
      factorUnit('yd', 'yd', 'Yard', 0.9144),
      factorUnit('ft', 'ft', 'Foot', 0.3048),
      factorUnit('in', 'in', 'Inch', 0.0254),
      factorUnit('nmi', 'nmi', 'Nautical mile', 1852),
      factorUnit('au', 'AU', 'Astronomical unit', 1.495978707e11),
      factorUnit('ly', 'ly', 'Light year', 9.4607304725808e15),
    ],
  },
  {
    id: 'mass', name: 'Weight / mass', defaultFrom: 'kg', defaultTo: 'g',
    units: [
      factorUnit('kg', 'kg', 'Kilogram', 1),
      factorUnit('g', 'g', 'Gram', 0.001),
      factorUnit('mg', 'mg', 'Milligram', 1e-6),
      factorUnit('t', 't', 'Metric ton', 1000),
      factorUnit('lb', 'lb', 'Pound', 0.45359237),
      factorUnit('oz', 'oz', 'Ounce', 0.028349523125),
      factorUnit('st', 'st', 'Stone', 6.35029318),
      factorUnit('gr', 'gr', 'Grain', 6.479891e-5),
      factorUnit('ug', 'µg', 'Microgram', 1e-9),
      factorUnit('ct', 'ct', 'Carat', 0.0002),
      factorUnit('ston', 'ton US', 'Short ton', 907.18474),
      factorUnit('lton', 'ton UK', 'Long ton', 1016.0469088),
      factorUnit('ozt', 'oz t', 'Troy ounce', 0.0311034768),
      factorUnit('dwt', 'dwt', 'Pennyweight', 0.00155517384),
    ],
  },
  {
    id: 'temperature', name: 'Temperature', defaultFrom: 'c', defaultTo: 'f',
    units: [
      affineUnit('c', '°C', 'Celsius', (v) => v, (v) => v),
      affineUnit('f', '°F', 'Fahrenheit', (v) => (v - 32) * 5 / 9, (v) => v * 9 / 5 + 32),
      affineUnit('k', 'K', 'Kelvin', (v) => v - 273.15, (v) => v + 273.15),
      affineUnit('r', '°R', 'Rankine', (v) => (v - 491.67) * 5 / 9, (v) => (v + 273.15) * 9 / 5),
    ],
  },
  {
    id: 'area', name: 'Area', defaultFrom: 'm2', defaultTo: 'ft2',
    units: [
      factorUnit('m2', 'm²', 'Square meter', 1),
      factorUnit('km2', 'km²', 'Square kilometer', 1e6),
      factorUnit('cm2', 'cm²', 'Square centimeter', 1e-4),
      factorUnit('mm2', 'mm²', 'Square millimeter', 1e-6),
      factorUnit('ha', 'ha', 'Hectare', 10000),
      factorUnit('acre', 'ac', 'Acre', 4046.8564224),
      factorUnit('ft2', 'ft²', 'Square foot', 0.09290304),
      factorUnit('in2', 'in²', 'Square inch', 0.00064516),
      factorUnit('yd2', 'yd²', 'Square yard', 0.83612736),
      factorUnit('mi2', 'mi²', 'Square mile', 2589988.110336),
    ],
  },
  {
    id: 'volume', name: 'Volume', defaultFrom: 'l', defaultTo: 'gal',
    units: [
      factorUnit('l', 'L', 'Liter', 1),
      factorUnit('ml', 'mL', 'Milliliter', 0.001),
      factorUnit('m3', 'm³', 'Cubic meter', 1000),
      factorUnit('cm3', 'cm³', 'Cubic centimeter', 0.001),
      factorUnit('ft3', 'ft³', 'Cubic foot', 28.316846592),
      factorUnit('in3', 'in³', 'Cubic inch', 0.016387064),
      factorUnit('gal', 'gal', 'US gallon', 3.785411784),
      factorUnit('qt', 'qt', 'US quart', 0.946352946),
      factorUnit('pt', 'pt', 'US pint', 0.473176473),
      factorUnit('cup', 'cup', 'US cup', 0.2365882365),
      factorUnit('floz', 'fl oz', 'US fluid ounce', 0.0295735295625),
      factorUnit('tbsp', 'tbsp', 'Tablespoon', 0.01478676478125),
      factorUnit('tsp', 'tsp', 'Teaspoon', 0.00492892159375),
      factorUnit('galuk', 'gal UK', 'Imperial gallon', 4.54609),
    ],
  },
  {
    id: 'speed', name: 'Speed', defaultFrom: 'kmh', defaultTo: 'mph',
    units: [
      factorUnit('mps', 'm/s', 'Meter per second', 1),
      factorUnit('kmh', 'km/h', 'Kilometer per hour', 1 / 3.6),
      factorUnit('mph', 'mph', 'Mile per hour', 0.44704),
      factorUnit('knot', 'kn', 'Knot', 0.514444444444),
      factorUnit('fps', 'ft/s', 'Foot per second', 0.3048),
    ],
  },
  {
    id: 'time', name: 'Time', defaultFrom: 'h', defaultTo: 'min',
    units: [
      factorUnit('s', 's', 'Second', 1),
      factorUnit('ms', 'ms', 'Millisecond', 0.001),
      factorUnit('us', 'µs', 'Microsecond', 1e-6),
      factorUnit('ns', 'ns', 'Nanosecond', 1e-9),
      factorUnit('min', 'min', 'Minute', 60),
      factorUnit('h', 'h', 'Hour', 3600),
      factorUnit('day', 'd', 'Day', 86400),
      factorUnit('week', 'wk', 'Week', 604800),
      factorUnit('month', 'mo', 'Month (avg)', 2629800),
      factorUnit('year', 'yr', 'Year (avg)', 31557600),
    ],
  },
  {
    id: 'data', name: 'Data', defaultFrom: 'mb', defaultTo: 'gb',
    units: [
      factorUnit('b', 'B', 'Byte', 1),
      factorUnit('kb', 'KB', 'Kilobyte', 1000),
      factorUnit('mb', 'MB', 'Megabyte', 1e6),
      factorUnit('gb', 'GB', 'Gigabyte', 1e9),
      factorUnit('tb', 'TB', 'Terabyte', 1e12),
      factorUnit('pb', 'PB', 'Petabyte', 1e15),
      factorUnit('kib', 'KiB', 'Kibibyte', 1024),
      factorUnit('mib', 'MiB', 'Mebibyte', 1048576),
      factorUnit('gib', 'GiB', 'Gibibyte', 1073741824),
      factorUnit('tib', 'TiB', 'Tebibyte', 1099511627776),
      factorUnit('bit', 'bit', 'Bit', 0.125),
      factorUnit('kbit', 'kbit', 'Kilobit', 125),
      factorUnit('mbit', 'Mbit', 'Megabit', 125000),
      factorUnit('gbit', 'Gbit', 'Gigabit', 125000000),
    ],
  },
  {
    id: 'pressure', name: 'Pressure', defaultFrom: 'bar', defaultTo: 'psi',
    units: [
      factorUnit('pa', 'Pa', 'Pascal', 1),
      factorUnit('kpa', 'kPa', 'Kilopascal', 1000),
      factorUnit('mpa', 'MPa', 'Megapascal', 1e6),
      factorUnit('bar', 'bar', 'Bar', 1e5),
      factorUnit('atm', 'atm', 'Atmosphere', 101325),
      factorUnit('psi', 'psi', 'Pound per square inch', 6894.757293168),
      factorUnit('mmhg', 'mmHg', 'Millimeter of mercury', 133.322387415),
      factorUnit('torr', 'Torr', 'Torr', 133.322368421),
    ],
  },
  {
    id: 'energy', name: 'Energy', defaultFrom: 'kj', defaultTo: 'kcal',
    units: [
      factorUnit('j', 'J', 'Joule', 1),
      factorUnit('kj', 'kJ', 'Kilojoule', 1000),
      factorUnit('cal', 'cal', 'Calorie', 4.184),
      factorUnit('kcal', 'kcal', 'Kilocalorie', 4184),
      factorUnit('wh', 'Wh', 'Watt-hour', 3600),
      factorUnit('kwh', 'kWh', 'Kilowatt-hour', 3.6e6),
      factorUnit('ev', 'eV', 'Electronvolt', 1.602176634e-19),
      factorUnit('btu', 'BTU', 'British thermal unit', 1055.05585262),
    ],
  },
  {
    id: 'power', name: 'Power', defaultFrom: 'kw', defaultTo: 'hp',
    units: [
      factorUnit('w', 'W', 'Watt', 1),
      factorUnit('kw', 'kW', 'Kilowatt', 1000),
      factorUnit('mw', 'MW', 'Megawatt', 1e6),
      factorUnit('hp', 'hp', 'Horsepower', 745.6998715823),
    ],
  },
  {
    id: 'force', name: 'Force', defaultFrom: 'n', defaultTo: 'lbf',
    units: [
      factorUnit('n', 'N', 'Newton', 1),
      factorUnit('kn', 'kN', 'Kilonewton', 1000),
      factorUnit('lbf', 'lbf', 'Pound-force', 4.4482216152605),
      factorUnit('kgf', 'kgf', 'Kilogram-force', 9.80665),
    ],
  },
  {
    id: 'angle', name: 'Angle', defaultFrom: 'deg', defaultTo: 'rad',
    units: [
      factorUnit('deg', '°', 'Degree', Math.PI / 180),
      factorUnit('rad', 'rad', 'Radian', 1),
      factorUnit('grad', 'grad', 'Gradian', Math.PI / 200),
      factorUnit('turn', 'turn', 'Turn', Math.PI * 2),
    ],
  },
  {
    id: 'frequency', name: 'Frequency', defaultFrom: 'mhz', defaultTo: 'ghz',
    units: [
      factorUnit('hz', 'Hz', 'Hertz', 1),
      factorUnit('khz', 'kHz', 'Kilohertz', 1000),
      factorUnit('mhz', 'MHz', 'Megahertz', 1e6),
      factorUnit('ghz', 'GHz', 'Gigahertz', 1e9),
    ],
  },
  {
    id: 'fuel', name: 'Fuel economy', defaultFrom: 'mpg', defaultTo: 'l100km',
    units: [
      // Base unit is km per litre; inverse units use affine hooks.
      affineUnit('kml', 'km/L', 'Kilometer per liter', (v) => v, (v) => v),
      affineUnit('l100km', 'L/100km', 'Liters per 100 km', (v) => 100 / v, (v) => 100 / v),
      affineUnit('mpg', 'MPG US', 'Miles per US gallon', (v) => v * 1.609344 / 3.785411784, (v) => v * 3.785411784 / 1.609344),
      affineUnit('mpguk', 'MPG UK', 'Miles per imperial gallon', (v) => v * 1.609344 / 4.54609, (v) => v * 4.54609 / 1.609344),
      affineUnit('mil', 'mi/L', 'Miles per liter', (v) => v * 1.609344, (v) => v / 1.609344),
    ],
  },
  {
    id: 'torque', name: 'Torque', defaultFrom: 'nm', defaultTo: 'lbft',
    units: [
      factorUnit('nm', 'N·m', 'Newton meter', 1),
      factorUnit('knm', 'kN·m', 'Kilonewton meter', 1000),
      factorUnit('kgfm', 'kgf·m', 'Kilogram-force meter', 9.80665),
      factorUnit('lbft', 'lbf·ft', 'Pound-force foot', 1.3558179483314),
      factorUnit('lbin', 'lbf·in', 'Pound-force inch', 0.11298482902762),
      factorUnit('ozin', 'ozf·in', 'Ounce-force inch', 0.007061551833),
    ],
  },
  {
    id: 'flow', name: 'Volume flow', defaultFrom: 'lmin', defaultTo: 'gpm',
    units: [
      // Base unit is litres per second.
      factorUnit('ls', 'L/s', 'Liter per second', 1),
      factorUnit('lmin', 'L/min', 'Liter per minute', 1 / 60),
      factorUnit('lh', 'L/h', 'Liter per hour', 1 / 3600),
      factorUnit('m3s', 'm³/s', 'Cubic meter per second', 1000),
      factorUnit('m3h', 'm³/h', 'Cubic meter per hour', 1000 / 3600),
      factorUnit('gpm', 'gal/min', 'US gallon per minute', 3.785411784 / 60),
      factorUnit('gph', 'gal/h', 'US gallon per hour', 3.785411784 / 3600),
      factorUnit('cfm', 'ft³/min', 'Cubic foot per minute', 28.316846592 / 60),
    ],
  },
  {
    id: 'datarate', name: 'Data rate', defaultFrom: 'mbps', defaultTo: 'mbps',
    units: [
      factorUnit('bps', 'bit/s', 'Bit per second', 1),
      factorUnit('kbps', 'kbit/s', 'Kilobit per second', 1000),
      factorUnit('mbps', 'Mbit/s', 'Megabit per second', 1e6),
      factorUnit('gbps', 'Gbit/s', 'Gigabit per second', 1e9),
      factorUnit('tbps', 'Tbit/s', 'Terabit per second', 1e12),
      factorUnit('Bs', 'B/s', 'Byte per second', 8),
      factorUnit('KBs', 'KB/s', 'Kilobyte per second', 8000),
      factorUnit('MBs', 'MB/s', 'Megabyte per second', 8e6),
      factorUnit('GBs', 'GB/s', 'Gigabyte per second', 8e9),
      factorUnit('MiBs', 'MiB/s', 'Mebibyte per second', 8 * 1048576),
    ],
  },
  {
    id: 'radiation', name: 'Radiation', defaultFrom: 'msv', defaultTo: 'sv',
    units: [
      factorUnit('bq', 'Bq', 'Becquerel', 1),
      factorUnit('kbq', 'kBq', 'Kilobecquerel', 1000),
      factorUnit('mbq', 'MBq', 'Megabecquerel', 1e6),
      factorUnit('gy', 'Gy', 'Gray', 1),
      factorUnit('mgy', 'mGy', 'Milligray', 0.001),
      factorUnit('sv', 'Sv', 'Sievert', 1),
      factorUnit('msv', 'mSv', 'Millisievert', 0.001),
      factorUnit('usv', 'µSv', 'Microsievert', 1e-6),
    ],
  },
  {
    id: 'concentration', name: 'Concentration', defaultFrom: 'mgl', defaultTo: 'moll',
    units: [
      // Approximate: mg/L ≈ ppm for water; mol/L uses glucose-like 180 g/mol.
      factorUnit('mgl', 'mg/L', 'Milligram per liter', 1),
      factorUnit('gl', 'g/L', 'Gram per liter', 1000),
      factorUnit('ugl', 'µg/L', 'Microgram per liter', 0.001),
      factorUnit('ppm', 'ppm', 'Parts per million (water)', 1),
      factorUnit('ppb', 'ppb', 'Parts per billion (water)', 0.001),
      factorUnit('moll', 'mol/L', 'Mole per liter (approx)', 180000),
      factorUnit('mmol', 'mmol/L', 'Millimole per liter (approx)', 180),
      factorUnit('pct', '%', 'Percent (mass/volume)', 10000),
    ],
  },
  {
    id: 'current', name: 'Electric current', defaultFrom: 'a', defaultTo: 'ma',
    units: [
      factorUnit('a', 'A', 'Ampere', 1),
      factorUnit('ma', 'mA', 'Milliampere', 0.001),
      factorUnit('ua', 'µA', 'Microampere', 1e-6),
      factorUnit('ka', 'kA', 'Kiloampere', 1000),
    ],
  },
  {
    id: 'voltage', name: 'Voltage', defaultFrom: 'v', defaultTo: 'mv',
    units: [
      factorUnit('v', 'V', 'Volt', 1),
      factorUnit('mv', 'mV', 'Millivolt', 0.001),
      factorUnit('uv', 'µV', 'Microvolt', 1e-6),
      factorUnit('kv', 'kV', 'Kilovolt', 1000),
      factorUnit('mv2', 'MV', 'Megavolt', 1e6),
    ],
  },
  {
    id: 'resistance', name: 'Resistance', defaultFrom: 'ohm', defaultTo: 'kohm',
    units: [
      factorUnit('ohm', 'Ω', 'Ohm', 1),
      factorUnit('mohm', 'mΩ', 'Milliohm', 0.001),
      factorUnit('kohm', 'kΩ', 'Kiloohm', 1000),
      factorUnit('mohm2', 'MΩ', 'Megaohm', 1e6),
    ],
  },
  {
    id: 'capacitance', name: 'Capacitance', defaultFrom: 'f', defaultTo: 'uf',
    units: [
      factorUnit('f', 'F', 'Farad', 1),
      factorUnit('mf', 'mF', 'Millifarad', 0.001),
      factorUnit('uf', 'µF', 'Microfarad', 1e-6),
      factorUnit('nf', 'nF', 'Nanofarad', 1e-9),
      factorUnit('pf', 'pF', 'Picofarad', 1e-12),
    ],
  },
]);

/** Convert a value between two units of the same category. */
export function convert(value, categoryId, fromId, toId) {
  const category = UNIT_CATEGORIES.find((entry) => entry.id === categoryId);
  if (!category) throw new CalculatorError(`unknown category ${categoryId}`);
  const from = category.units.find((unit) => unit.id === fromId);
  const to = category.units.find((unit) => unit.id === toId);
  if (!from || !to) throw new CalculatorError('unknown unit');
  const base = from.toBase ? from.toBase(value) : value * from.factor;
  return to.fromBase ? to.fromBase(base) : base / to.factor;
}

/** Human-readable number: grouped, trimmed, with exponential fallback. */
export function formatNumber(value, locale = 'en', significantDigits = 12) {
  if (Number.isNaN(value)) return 'Error';
  if (!Number.isFinite(value)) return value > 0 ? '∞' : '−∞';
  const normalized = Object.is(value, -0) ? 0 : value;
  const abs = Math.abs(normalized);
  if (abs !== 0 && (abs >= 1e15 || abs < 1e-6)) {
    return normalized
      .toExponential(8)
      .replace(/(\.\d*?)0+e/, '$1e')
      .replace(/\.e/, 'e')
      .replace('e+', 'e');
  }
  return new Intl.NumberFormat(locale, {
    maximumSignificantDigits: significantDigits,
    useGrouping: true,
  }).format(normalized);
}
