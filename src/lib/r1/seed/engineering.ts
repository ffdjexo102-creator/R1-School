import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

const eleSkills = [
  sk('ele-circuit-basics', 'Circuit Fundamentals', 'Voltage, current, resistance and Ohm\'s law.', 1, 1),
  sk('ele-kirchhoff', 'Kirchhoff & Series-Parallel', 'Loop and node analysis of combined circuits.', 1, 2),
  sk('ele-ac-power', 'AC & Power', 'Alternating current, impedance and power.', 2, 1),
  sk('ele-components', 'Components & Devices', 'Diodes, transistors, capacitors and sensors.', 2, 2),
  sk('ele-digital-logic', 'Digital Logic', 'Gates, combinational and sequential logic.', 3, 1),
  sk('ele-microcontrollers', 'Microcontrollers & Interfacing', 'Embedded systems, IO and signal interfacing.', 3, 2),
  sk('ele-instrumentation', 'Instrumentation & Measurement', 'Measurement, error and test equipment.', 4, 1),
  sk('ele-power-electronics', 'Power Electronics', 'Converters, regulators and efficiency.', 4, 2),
];

const eleQuestions = [
  // ���� Circuit Fundamentals ������������������������������������������������������������������������������������������������������
  q('ele-circuit-basics', 1, 'Voltage is measured in:', ['Volts', 'Amps', 'Ohms', 'Watts'], 0, 'Voltage uses volts.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-circuit-basics', 2, 'Ohm\'s law states:', ['V = IR', 'V = I/R', 'V = R/I', 'V = I + R'], 0, 'Voltage equals current times resistance.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-circuit-basics', 3, 'A 9 V battery drives 3 A through a resistor. Its resistance is:', ['3 Ω', '27 Ω', '0.33 Ω', '12 Ω'], 0, 'R = V/I = 9/3 = 3 Ω.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('ele-circuit-basics', 4, 'In a series circuit, the current:', ['Is the same through every element', 'Splits by resistance', 'Is zero', 'Depends on position'], 0, 'Series current is identical everywhere.', { knowledge: 1, reasoning: 1 }, 35),
  q('ele-circuit-basics', 5, 'Two 6 Ω resistors in parallel give a total of:', ['3 Ω', '12 Ω', '6 Ω', '0.5 Ω'], 0, '6�6/(6+6) = 3 Ω.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  // ���� Kirchhoff & Series-Parallel ����������������������������������������������������������������������������������������
  q('ele-kirchhoff', 1, 'KCL states the sum of currents entering a node:', ['Equals the sum leaving', 'Is always zero', 'Doubles', 'Is undefined'], 0, 'Charge conservation: inflow = outflow.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-kirchhoff', 2, 'KVL states the sum of voltages around a closed loop:', ['Equals zero', 'Equals the battery size', 'Doubles', 'Is infinite'], 0, 'Energy conservation: loop sum is zero.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-kirchhoff', 3, 'A 10 V source feeds R1 = 4 Ω in series with R2 = 6 Ω. The voltage across R2 is:', ['6 V', '4 V', '10 V', '2 V'], 0, 'Voltage divides by resistance: 10�6/10 = 6 V.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('ele-kirchhoff', 4, 'A node has 2 A entering and 1.5 A leaving on one branch. The remaining branch must carry:', ['0.5 A leaving', '0.5 A entering', '3.5 A entering', '0 A'], 0, '2 �� 1.5 = 0.5 A must leave.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  q('ele-kirchhoff', 5, 'A circuit\'s loop equation gives I = 2 A. The source is 12 V. The total resistance seen is:', ['6 Ω', '24 Ω', '3 Ω', '10 Ω'], 0, 'R = 12/2 = 6 Ω.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  // ���� AC & Power ��������������������������������������������������������������������������������������������������������������������������
  q('ele-ac-power', 1, 'Mains AC alternates at which frequency in most countries?', ['50 Hz', '5 Hz', '500 Hz', '1 kHz'], 0, '50/60 Hz is standard mains frequency.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-ac-power', 2, 'Power in a DC circuit equals:', ['V � I', 'V / I', 'I / V', 'V + I'], 0, 'P = VI.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-ac-power', 3, 'A 230 V kettle draws 10 A. Its power is:', ['2,300 W', '23 W', '230 W', '11,500 W'], 0, '230 � 10 = 2,300 W.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('ele-ac-power', 4, 'An inductor opposes changes in:', ['Current', 'Voltage only', 'Frequency', 'Resistance'], 0, 'Inductors resist current change.', { knowledge: 1, reasoning: 1 }, 35),
  q('ele-ac-power', 5, 'A 5 Ω heater on 230 V mains draws how much current?', ['46 A', '5 A', '230 A', '1,150 A'], 0, 'I = 230/5 = 46 A.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  // ���� Components & Devices ������������������������������������������������������������������������������������������������������
  q('ele-components', 1, 'A diode conducts current:', ['In one direction only', 'Both ways', 'Never', 'Only in the dark'], 0, 'Diodes are one-way valves.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-components', 2, 'A capacitor stores:', ['Electrical charge', 'Magnetic fields only', 'Heat', 'Sound'], 0, 'Capacitors store charge in an electric field.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ele-components', 3, 'A transistor acts as:', ['An amplifier or switch', 'A resistor only', 'A battery', 'A motor'], 0, 'Transistors amplify and switch.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-components', 4, 'A light-dependent resistor changes resistance with:', ['Light level', 'Temperature only', 'Humidity', 'Voltage'], 0, 'LDRs sense illumination.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ele-components', 5, 'A relay allows a low-power circuit to:', ['Control a high-power circuit', 'Generate electricity', 'Store data', 'Rectify AC'], 0, 'Relays isolate control from load.', { knowledge: 1, reasoning: 1 }, 35),
  // ���� Digital Logic ��������������������������������������������������������������������������������������������������������������������
  q('ele-digital-logic', 1, 'An AND gate outputs 1 only when:', ['All inputs are 1', 'Any input is 1', 'No inputs are 1', 'Inputs differ'], 0, 'AND requires all true.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-digital-logic', 2, 'An OR gate outputs 1 when:', ['At least one input is 1', 'All inputs are 0', 'Inputs are equal', 'Inputs differ'], 0, 'OR requires any true.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ele-digital-logic', 3, 'A NOT gate:', ['Inverts its input', 'Doubles its input', 'Holds its input', 'Counts its input'], 0, 'NOT flips 0� 1.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ele-digital-logic', 4, 'A flip-flop stores:', ['One bit of state', 'Voltage forever', 'AC power', 'A password'], 0, 'Flip-flops are the memory of sequential logic.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-digital-logic', 5, 'NAND gates are called universal because:', ['Any logic circuit can be built from them', 'They are fastest', 'They save power', 'They are rare'], 0, 'Universality: NAND can form every gate.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Microcontrollers & Interfacing ����������������������������������������������������������������������������������
  q('ele-microcontrollers', 1, 'A microcontroller runs:', ['A stored program', 'Only hardware', 'Only memory', 'A motor'], 0, 'MCUs execute embedded firmware.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ele-microcontrollers', 2, 'A GPIO pin can be configured as:', ['Input or output', 'Only input', 'Only output', 'Only power'], 0, 'GPIO is bidirectional.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-microcontrollers', 3, 'An ADC converts:', ['Analog voltage to digital number', 'Digital to analog', 'Voltage to current', 'Light to sound'], 0, 'ADCs sample analog signals.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-microcontrollers', 4, 'A button wired as input with a pull-up resistor reads:', ['High when unpressed, low when pressed', 'Always high', 'Always low', 'Random'], 0, 'Pull-ups give a defined idle level.', { knowledge: 1, reasoning: 1 }, 40),
  q('ele-microcontrollers', 5, 'An LED needs a series resistor primarily to:', ['Limit current', 'Filter noise', 'Store charge', 'Boost brightness'], 0, 'Current limiting protects the LED.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Instrumentation & Measurement ������������������������������������������������������������������������������������
  q('ele-instrumentation', 1, 'A multimeter can measure:', ['Voltage, current and resistance', 'Only temperature', 'Only light', 'Only weight'], 0, 'Multimeters measure electrical quantities.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ele-instrumentation', 2, 'An ammeter must be connected:', ['In series with the load', 'In parallel', 'Across the battery only', 'Nowhere'], 0, 'Series connection measures current flow.', { knowledge: 1, reasoning: 1 }, 35),
  q('ele-instrumentation', 3, 'A voltmeter is connected:', ['In parallel', 'In series', 'To ground only', 'To a motor'], 0, 'Parallel connection measures potential difference.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-instrumentation', 4, 'Systematic measurement error:', ['Biases results consistently', 'Averages to zero', 'Only affects light', 'Is random'], 0, 'Systematic error skews consistently.', { knowledge: 1, reasoning: 1 }, 35),
  q('ele-instrumentation', 5, 'An oscilloscope primarily shows:', ['Signal shape over time', 'Resistance', 'Battery life', 'Temperature'], 0, 'Scopes display waveforms.', { knowledge: 1, memory: 0.8 }, 30),
  // ���� Power Electronics ������������������������������������������������������������������������������������������������������������
  q('ele-power-electronics', 1, 'A rectifier converts:', ['AC to DC', 'DC to AC', 'Analog to digital', 'Heat to light'], 0, 'Rectifiers turn AC into DC.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-power-electronics', 2, 'A voltage regulator maintains:', ['A steady output voltage', 'A steady input current', 'Zero voltage', 'Max power'], 0, 'Regulators hold output stable.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('ele-power-electronics', 3, 'Efficiency is:', ['Output power / input power', 'Input / output', 'Voltage / current', '1 �� resistance'], 0, 'Efficiency = Pout/Pin.', { knowledge: 1, memory: 0.8 }, 30),
  q('ele-power-electronics', 4, 'A buck converter steps:', ['Voltage down, current up', 'Voltage up, current down', 'AC to DC', 'Frequency up'], 0, 'Buck converters reduce voltage.', { knowledge: 1, reasoning: 1 }, 35),
  impossible('ele-power-electronics', 'An 80%-efficient charger converts mains AC to 100 W DC output. Derive the input power and the losses, then redesign the power stage to exceed 92% efficiency: choose a topology, switching frequency and component trade-offs, quantify where the remaining losses live, and state how you would verify the result.', 'A complete answer derives P_in = P_out / eta (125 W input, 25 W losses), breaks losses down (switching, conduction, magnetics, control), chooses a topology with justification (e.g. LLC or phase-shifted full bridge over flyback at this power), justifies switching-frequency trade-offs, and specifies an efficiency verification plan (calorimetric or precision power measurement).', 'power-stage-design-and-loss-analysis', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const electronics: R1SeedDomain = {
  slug: 'electronics-and-electrical-engineering',
  stages: [
    st(1, 'Circuits', 'DC fundamentals and analysis laws.'),
    st(2, 'AC & Devices', 'AC power and electronic components.'),
    st(3, 'Digital & Embedded', 'Logic and microcontrollers.'),
    st(4, 'Measurement & Power', 'Instrumentation and power conversion.'),
  ],
  skills: eleSkills,
  questions: eleQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const mecSkills = [
  sk('mec-statics', 'Statics', 'Forces, moments, equilibrium and free-body diagrams.', 1, 1),
  sk('mec-dynamics', 'Dynamics', 'Motion, Newton\'s laws and energy.', 1, 2),
  sk('mec-materials', 'Materials & Strength', 'Stress, strain and material behaviour.', 2, 1),
  sk('mec-mechanisms', 'Mechanisms & Machines', 'Levers, gears, linkages and transmissions.', 2, 2),
  sk('mec-thermodynamics', 'Thermodynamics', 'Heat, work, energy conversion and cycles.', 3, 1),
  sk('mec-fluids', 'Fluid Mechanics', 'Pressure, flow and pumps.', 3, 2),
  sk('mec-manufacturing', 'Manufacturing Processes', 'Machining, forming, joining and tolerances.', 4, 1),
  sk('mec-design', 'Design & CAD', 'Design process, drafting and analysis.', 4, 2),
];

const mecQuestions = [
  // ���� Statics ��������������������������������������������������������������������������������������������������������������������������������
  q('mec-statics', 1, 'Force is measured in:', ['Newtons', 'Joules', 'Watts', 'Pascals'], 0, 'Force uses newtons.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-statics', 2, 'A body in equilibrium has:', ['Zero net force and zero net moment', 'Maximum force', 'Constant velocity only', 'Zero mass'], 0, 'Equilibrium means balanced loads.', { knowledge: 1, reasoning: 1 }, 35),
  q('mec-statics', 3, 'A 100 N weight hangs from a cable. The cable tension is:', ['100 N', '50 N', '200 N', '0 N'], 0, 'Static support balances the load.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('mec-statics', 4, 'A moment (torque) is:', ['Force � perpendicular distance', 'Force / distance', 'Mass � velocity', 'Weight � height'], 0, 'Torque = F � d.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-statics', 5, 'A 2 m seesaw pivots at its centre. A 30 kg child sits 1 m left; a 20 kg child sits 1.5 m right. The seesaw:', ['Tilts right (30�1 < 20�1.5 is false � 30 > 30, balanced)', 'Is balanced', 'Tilts left', 'Spins'], 0, 'Moments: 30�1 = 30 vs 20�1.5 = 30 � perfectly balanced.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Dynamics ������������������������������������������������������������������������������������������������������������������������������
  q('mec-dynamics', 1, 'Newton\'s second law states:', ['F = ma', 'F = mv', 'F = m/a', 'F = v/a'], 0, 'Force equals mass times acceleration.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-dynamics', 2, 'A 5 kg object accelerates at 2 m/s². The net force is:', ['10 N', '2.5 N', '7 N', '52 N'], 0, '5 � 2 = 10 N.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('mec-dynamics', 3, 'Acceleration is the rate of change of:', ['Velocity', 'Mass', 'Weight', 'Distance only'], 0, 'Acceleration is dv/dt.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-dynamics', 4, 'A car doubles its speed. Its kinetic energy:', ['Quadruples', 'Doubles', 'Stays the same', 'Halves'], 0, 'KE �Ɲ v²: 2² = 4�.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  q('mec-dynamics', 5, 'A car rounds a corner at constant speed. Its velocity is changing because:', ['Direction changes', 'Speed changes', 'Mass changes', 'Road changes'], 0, 'Velocity includes direction.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Materials & Strength ������������������������������������������������������������������������������������������������������
  q('mec-materials', 1, 'Stress is defined as:', ['Force per unit area', 'Strain per unit force', 'Mass per volume', 'Energy per second'], 0, 'Stress = F/A.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-materials', 2, 'Strain measures:', ['Deformation relative to original length', 'Force', 'Hardness', 'Weight'], 0, 'Strain = �L/L.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mec-materials', 3, 'Young\'s modulus describes:', ['Stiffness', 'Density', 'Colour', 'Thermal expansion'], 0, 'E = stress/strain.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-materials', 4, 'A material that snaps without much deformation is:', ['Brittle', 'Ductile', 'Elastic', 'Porous'], 0, 'Brittle materials fracture abruptly.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mec-materials', 5, 'A steel cable of area 20 mm² carries 40 kN. The stress is:', ['2,000 MPa', '2 MPa', '800 MPa', '0.5 MPa'], 0, '40,000 N / 20 mm² = 2,000 N/mm² = 2,000 MPa.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Mechanisms & Machines ����������������������������������������������������������������������������������������������������
  q('mec-mechanisms', 1, 'A lever amplifies force when the load arm is:', ['Shorter than the effort arm', 'Longer than the effort arm', 'Equal', 'Zero'], 0, 'Short load arms multiply effort.', { knowledge: 1, reasoning: 1 }, 35),
  q('mec-mechanisms', 2, 'Two meshed gears: the smaller gear spins:', ['Faster', 'Slower', 'At the same speed', 'In reverse only'], 0, 'Gear ratio trades speed for torque.', { knowledge: 1, reasoning: 1 }, 35),
  q('mec-mechanisms', 3, 'A belt drive transmits power mainly via:', ['Friction between belt and pulley', 'Gear teeth', 'Chain links', 'Magnetic force'], 0, 'Friction drives flat/V belts.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-mechanisms', 4, 'A four-bar linkage converts:', ['Rotary motion into complex paths', 'Heat into motion', 'Light into motion', 'Nothing'], 0, 'Linkages shape motion paths.', { knowledge: 1, reasoning: 1 }, 35),
  q('mec-mechanisms', 5, 'A gearbox has a 20-tooth input and 60-tooth output. The torque ratio (output/input) is:', ['3�', '1/3�', 'Same', '2�'], 0, '60/20 = 3� torque, 1/3 speed.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Thermodynamics ������������������������������������������������������������������������������������������������������������������
  q('mec-thermodynamics', 1, 'Heat flows naturally from:', ['Hot to cold', 'Cold to hot', 'Everywhere', 'Nowhere'], 0, 'Heat moves down the temperature gradient.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mec-thermodynamics', 2, 'Energy cannot be created or destroyed is the:', ['First law', 'Second law', 'Third law', 'Law of inertia'], 0, 'Conservation of energy is the first law.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-thermodynamics', 3, 'An engine converts heat into:', ['Work', 'Mass', 'Voltage', 'Sound only'], 0, 'Heat engines produce mechanical work.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mec-thermodynamics', 4, 'The second law explains why engines:', ['Cannot be 100% efficient', 'Always run cold', 'Never work', 'Need no fuel'], 0, 'Entropy limits cycle efficiency.', { knowledge: 1, reasoning: 1 }, 35),
  q('mec-thermodynamics', 5, 'A Carnot engine operates between 400 K and 300 K. Its maximum efficiency is:', ['25%', '75%', '100%', '33%'], 0, '1 �� 300/400 = 25%.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Fluid Mechanics ����������������������������������������������������������������������������������������������������������������
  q('mec-fluids', 1, 'Pressure in a static fluid increases with:', ['Depth', 'Temperature only', 'Colour', 'Speed'], 0, 'Hydrostatic pressure grows with depth.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-fluids', 2, 'Pascal\'s principle means pressure applied to a confined fluid:', ['Transmits equally in all directions', 'Vanishes', 'Doubles each metre', 'Only moves up'], 0, 'Confined pressure propagates uniformly.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-fluids', 3, 'A pipe narrows and the fluid speeds up. Pressure there:', ['Drops', 'Rises', 'Stays equal', 'Becomes zero'], 0, 'Bernoulli: faster flow, lower pressure.', { knowledge: 1, reasoning: 1 }, 40),
  q('mec-fluids', 4, 'A pump is sized for a lift of 30 m of water. The required pressure is about:', ['294 kPa', '30 Pa', '3 kPa', '294 MPa'], 0, 'ρgh = 1000�9.8�30 �0� 294 kPa.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  q('mec-fluids', 5, 'An object floats when its:', ['Weight equals the displaced fluid weight', 'Weight exceeds buoyancy', 'Density exceeds fluid density', 'Volume is zero'], 0, 'Archimedes: buoyancy balances weight.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Manufacturing Processes ������������������������������������������������������������������������������������������������
  q('mec-manufacturing', 1, 'Turning is performed on a:', ['Lathe', 'Drill press', 'Grinder', 'Mould'], 0, 'Lathes turn rotating workpieces.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-manufacturing', 2, 'Welding joins parts by:', ['Melting and fusing material', 'Glue only', 'Bolts', 'Magnets'], 0, 'Welding fuses parent material.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mec-manufacturing', 3, 'A tolerance states:', ['The allowable size variation', 'The exact size', 'The colour', 'The weight'], 0, 'Tolerances bound dimension variation.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-manufacturing', 4, 'Injection moulding is ideal for:', ['High-volume plastic parts', 'One-off metal parts', 'Prototype boards', 'Castings only'], 0, 'Moulding suits mass production.', { knowledge: 1, reasoning: 1 }, 35),
  q('mec-manufacturing', 5, 'Two parts must always fit together yet both have tolerances. The design must ensure:', ['The worst-case extremes still fit', 'Nominal sizes match', 'Colours match', 'Weights match'], 0, 'Worst-case fit analysis guards assembly.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Design & CAD ����������������������������������������������������������������������������������������������������������������������
  q('mec-design', 1, 'CAD stands for:', ['Computer-Aided Design', 'Central Automatic Drafting', 'Calculated Assembly Device', 'Computer Analysed Drawings'], 0, 'CAD is computer-aided design.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-design', 2, 'A design specification should state:', ['Measurable requirements', 'Only the budget', 'Only the colour', 'Nothing'], 0, 'Specs anchor the design process.', { knowledge: 1, reasoning: 1 }, 35),
  q('mec-design', 3, 'FEA (finite element analysis) predicts:', ['Stress and deformation', 'Colour', 'Price', 'Weight only'], 0, 'FEA simulates structural behaviour.', { knowledge: 1, memory: 0.8 }, 30),
  q('mec-design', 4, 'A prototype exists to:', ['Test assumptions early', 'Replace production', 'Be the final product', 'Show to customers only'], 0, 'Prototypes de-risk design decisions.', { knowledge: 1, reasoning: 1 }, 35),
  impossible('mec-design', 'A welded beam assembly passes FEA but fails in a simple physical test because the model ignored weld defects and residual stress. Redesign the FEA workflow: define the modelling decisions that matter (welds, boundary conditions, material data), the validation experiments, and the safety factors that account for the gap between model and reality.', 'A complete answer identifies the weld-modelling gap (residual stress, heat-affected zone, defects), redesigns the workflow (weld geometry and submodelling, realistic boundary conditions, measured material data), specifies validation experiments (strain gauging, coupon and full-scale tests), and justifies safety factors that close the model-reality gap.', 'simulation-validation-and-design-judgement', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const mechanicalEngineering: R1SeedDomain = {
  slug: 'mechanical-engineering',
  stages: [
    st(1, 'Mechanics of Bodies', 'Statics and dynamics.'),
    st(2, 'Materials & Machines', 'Strength of materials and mechanisms.'),
    st(3, 'Energy & Fluids', 'Thermodynamics and fluid mechanics.'),
    st(4, 'Making & Designing', 'Manufacturing and design practice.'),
  ],
  skills: mecSkills,
  questions: mecQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const civSkills = [
  sk('civ-structures', 'Structures & Loads', 'Loads, beams, columns and structural safety.', 1, 1),
  sk('civ-materials', 'Construction Materials', 'Concrete, steel, timber and their behaviour.', 1, 2),
  sk('civ-soil', 'Soil & Foundations', 'Soil behaviour, foundations and ground stability.', 2, 1),
  sk('civ-water', 'Hydraulics & Water Systems', 'Water supply, drainage and hydraulics.', 2, 2),
  sk('civ-transport', 'Transport Engineering', 'Roads, pavements and traffic systems.', 3, 1),
  sk('civ-geomatics', 'Geomatics & Surveying', 'Measurements, levelling and site layout.', 3, 2),
  sk('civ-construction', 'Construction Management', 'Sequencing, safety and quality on site.', 4, 1),
  sk('civ-sustainability', 'Sustainable Civil Engineering', 'Resilience, environment and lifecycle.', 4, 2),
];

const civQuestions = [
  // ���� Structures & Loads ����������������������������������������������������������������������������������������������������������
  q('civ-structures', 1, 'A beam primarily resists:', ['Bending', 'Torsion only', 'Compression only', 'Sound'], 0, 'Beams carry transverse loads in bending.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-structures', 2, 'A column primarily carries:', ['Compression', 'Tension', 'Shear only', 'Wind only'], 0, 'Columns are compression members.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('civ-structures', 3, 'Dead loads are:', ['Permanent weights of the structure itself', 'Moving vehicles', 'Wind gusts', 'Snow only'], 0, 'Dead load = self-weight and fixed items.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-structures', 4, 'Live loads include:', ['People and movable items', 'The concrete slab', 'Steel beams', 'The foundations'], 0, 'Live loads are transient.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-structures', 5, 'Doubling a beam\'s depth (with same width and material) multiplies its bending strength by about:', ['4', '2', '8', '1.5'], 0, 'Section modulus scales with d² (roughly 4�).', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Construction Materials ��������������������������������������������������������������������������������������������������
  q('civ-materials', 1, 'Concrete is strong in:', ['Compression', 'Tension', 'Bending only', 'Shear only'], 0, 'Concrete excels in compression.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-materials', 2, 'Steel is strong in:', ['Both tension and compression', 'Compression only', 'Tension only', 'Neither'], 0, 'Steel resists both.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('civ-materials', 3, 'Reinforced concrete uses steel bars to:', ['Carry tension', 'Add colour', 'Reduce weight', 'Speed curing'], 0, 'Steel handles tensile forces concrete cannot.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-materials', 4, 'Curing concrete means:', ['Keeping it moist so it gains strength', 'Painting it', 'Drying it fast', 'Freezing it'], 0, 'Curing maintains hydration for strength gain.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-materials', 5, 'A concrete mix design is 1:2:4 (cement:sand:aggregate). Increasing the water beyond spec will:', ['Reduce strength', 'Increase strength', 'Speed curing', 'Do nothing'], 0, 'Excess water weakens concrete.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Soil & Foundations ����������������������������������������������������������������������������������������������������������
  q('civ-soil', 1, 'Bearing capacity is the soil\'s ability to:', ['Support loads without excessive settlement', 'Drain water', 'Compress', 'Erode'], 0, 'Bearing capacity limits foundation load.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-soil', 2, 'A foundation spreads building loads:', ['Over a larger soil area', 'Into the air', 'Onto the roof', 'Into the walls'], 0, 'Footings distribute load to the ground.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-soil', 3, 'Clay soil is most problematic because it:', ['Swells and shrinks with moisture', 'Is too hard', 'Has no particles', 'Is magnetic'], 0, 'Expansive clays move with water content.', { knowledge: 1, memory: 0.8 }, 35),
  q('civ-soil', 4, 'A building settles unevenly, cracking its walls. The most likely cause is:', ['Differential settlement', 'Excess paint', 'Wind load', 'Colour'], 0, 'Uneven support settlement cracks structure.', { reasoning: 1, knowledge: 1 }, 40),
  q('civ-soil', 5, 'Groundwater at a site drops, shrinking the clay beneath a slab. The resulting damage is:', ['Settlement from soil volume change', 'Wind damage', 'Overload', 'No damage possible'], 0, 'Dessication shrinkage moves foundations.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Hydraulics & Water Systems ������������������������������������������������������������������������������������������
  q('civ-water', 1, 'Water supply systems rely on:', ['Pressure and pipe networks', 'Wind power only', 'Sunlight', 'No infrastructure'], 0, 'Pressurised networks deliver water.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('civ-water', 2, 'A sewer system transports:', ['Wastewater away from buildings', 'Drinking water to taps', 'Only rain to roofs', 'Air'], 0, 'Sewers collect and carry wastewater.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-water', 3, 'Storm drainage exists to:', ['Prevent urban flooding', 'Cool buildings', 'Water lawns', 'Generate power'], 0, 'Storm systems manage runoff.', { knowledge: 1, reasoning: 0.8 }, 30),
  q('civ-water', 4, 'Rain falling on sealed pavements increases:', ['Runoff volume and peak flow', 'Groundwater recharge', 'Soil fertility', 'Evaporation'], 0, 'Impervious surfaces speed runoff.', { reasoning: 1, knowledge: 1 }, 40),
  q('civ-water', 5, 'A river floods a new subdivision. The best structural mitigation is:', ['Detention storage and floodplain management', 'More houses', 'Paving the riverbed', 'Removing the river'], 0, 'Storage plus land management reduces peak flows.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Transport Engineering ����������������������������������������������������������������������������������������������������
  q('civ-transport', 1, 'Asphalt pavements carry traffic loads through:', ['Layered construction', 'Thin paint', 'Steel cables only', 'Magnets'], 0, 'Pavements are built in load-spreading layers.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-transport', 2, 'A road\'s superelevation helps vehicles:', ['Negotiate curves safely', 'Stop faster', 'Park', 'Cross rivers'], 0, 'Banking offsets centrifugal force.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-transport', 3, 'A roundabout mainly improves:', ['Safety and continuous flow', 'Top speed only', 'Parking', 'Fuel capacity'], 0, 'Roundabouts reduce conflict points.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-transport', 4, 'Traffic signals are timed to:', ['Optimise flow and safety', 'Create delays', 'Save paint', 'Heat the road'], 0, 'Signal timing manages demand.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('civ-transport', 5, 'A street redesign prioritises pedestrians and cyclists. The likely traffic outcome is:', ['Lower speeds and fewer severe crashes', 'More crashes', 'No change', 'Higher speeds'], 0, 'Calming measures improve safety.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Geomatics & Surveying ����������������������������������������������������������������������������������������������������
  q('civ-geomatics', 1, 'Levelling determines:', ['Height differences between points', 'Distances to the sun', 'Soil colour', 'Water speed'], 0, 'Levelling measures elevation differences.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-geomatics', 2, 'A total station measures:', ['Angles and distances', 'Only temperature', 'Only weight', 'Wind speed'], 0, 'Total stations capture position data.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-geomatics', 3, 'Setting out places:', ['Design points on the ground', 'Soil in trucks', 'Concrete forms', 'Traffic cones'], 0, 'Setting out marks construction geometry.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-geomatics', 4, 'A site survey must tie into:', ['A known coordinate datum', 'The nearest tree', 'The site gate', 'Local stories'], 0, 'Datum control ensures consistent coordinates.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-geomatics', 5, 'A contractor builds a wall 15 cm off its designed line. The most likely failure was:', ['Incorrect setting out or control', 'Too much paint', 'Fast concrete', 'Strong wind'], 0, 'Positional errors trace to survey control.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Construction Management ������������������������������������������������������������������������������������������������
  q('civ-construction', 1, 'A critical path schedule shows:', ['The longest dependent chain of tasks', 'The cheapest tasks', 'The safest tasks', 'The coloured tasks'], 0, 'Critical path drives project duration.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-construction', 2, 'Site safety requires:', ['Hazards identified and controlled', 'No equipment', 'Fast work only', 'Fewer workers'], 0, 'Risk control is the core of site safety.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-construction', 3, 'Quality control on site means:', ['Checking work against specifications', 'Working faster', 'Using cheaper materials', 'Fewer inspections'], 0, 'QC verifies compliance.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('civ-construction', 4, 'Pouring concrete in freezing weather requires:', ['Protection and temperature control', 'More water', 'Faster trucks', 'No change'], 0, 'Cold weather concreting needs thermal protection.', { reasoning: 1, knowledge: 1 }, 40),
  q('civ-construction', 5, 'A contractor saves money by omitting specified rebar. The responsible action is:', ['Stop the non-compliant work and correct it', 'Ignore it', 'Cover it quickly', 'Blame the design'], 0, 'Structural non-compliance must be corrected.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Sustainable Civil Engineering ������������������������������������������������������������������������������������
  q('civ-sustainability', 1, 'Green roofs primarily provide:', ['Stormwater retention and insulation', 'Parking', 'Highways', 'Storage sheds'], 0, 'Green roofs manage runoff and energy.', { knowledge: 1, memory: 0.8 }, 30),
  q('civ-sustainability', 2, 'Reusing demolition concrete as aggregate:', ['Reduces waste and virgin material use', 'Increases landfill', 'Is illegal', 'Slows traffic'], 0, 'Recycled aggregate conserves resources.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-sustainability', 3, 'Permeable pavement helps by:', ['Recharging groundwater and reducing runoff', 'Blocking water', 'Saving paint', 'Raising noise'], 0, 'Permeable surfaces infiltrate rainfall.', { knowledge: 1, reasoning: 1 }, 35),
  q('civ-sustainability', 4, 'A building\'s embodied carbon refers to:', ['Emissions from making its materials', 'Its heating bills', 'Its paint colour', 'Its height'], 0, 'Embodied carbon = material lifecycle emissions.', { knowledge: 1, memory: 0.8 }, 35),
  impossible('civ-sustainability', 'Design a flood-resilience strategy for a coastal city combining hard and nature-based defences. Specify the hydraulic performance targets, the design lives of each component, the maintenance regime, and the monitoring that triggers adaptive changes. Quantify how each element contributes to system-level resilience, not just local protection.', 'A complete answer combines seawalls or levees with wetlands, dunes or living shorelines; sets hydraulic performance targets (return periods, overtopping limits); assigns design lives and maintenance regimes per component; and defines monitoring with adaptive triggers, showing how the elements interact for system-level resilience rather than isolated local protection.', 'integrated-resilience-and-adaptive-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const civilEngineering: R1SeedDomain = {
  slug: 'civil-engineering',
  stages: [
    st(1, 'Structures & Materials', 'Loads, structural behaviour and materials.'),
    st(2, 'Ground & Water', 'Soils, foundations and hydraulics.'),
    st(3, 'Infrastructure', 'Transport and surveying.'),
    st(4, 'Delivery & Future', 'Construction management and sustainability.'),
  ],
  skills: civSkills,
  questions: civQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const robSkills = [
  sk('rob-kinematics', 'Kinematics & Locomotion', 'Degrees of freedom, motion and mobility.', 1, 1),
  sk('rob-actuation', 'Actuation & Drives', 'Motors, servos and transmissions.', 1, 2),
  sk('rob-sensors', 'Sensors & Perception', 'Sensing the environment and state estimation.', 2, 1),
  sk('rob-control', 'Control Systems', 'Feedback, PID and stability.', 2, 2),
  sk('rob-embedded', 'Embedded Robotics', 'Microcontrollers, wiring and real-time behaviour.', 3, 1),
  sk('rob-kinematics-analysis', 'Inverse Kinematics & Planning', 'Computing joint motion and path planning.', 3, 2),
  sk('rob-autonomy', 'Autonomy & AI', 'Navigation, mapping and decision-making.', 4, 1),
  sk('rob-design', 'Robotic System Design', 'Architecture, safety and integration.', 4, 2),
];

const robQuestions = [
  // ���� Kinematics & Locomotion ������������������������������������������������������������������������������������������������
  q('rob-kinematics', 1, 'Degrees of freedom count:', ['Independent motions a robot can make', 'Motors installed', 'Sensors fitted', 'Batteries'], 0, 'DOF = independent motion axes.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-kinematics', 2, 'A wheeled robot on flat ground typically has:', ['3 DOF (x, y, yaw)', '6 DOF', '1 DOF', '0 DOF'], 0, 'Planar robots move in x, y and rotate.', { knowledge: 1, reasoning: 1 }, 35),
  q('rob-kinematics', 3, 'A robotic arm with 6 joints has:', ['6 DOF', '2 DOF', '12 DOF', '3 DOF'], 0, 'One joint per DOF in serial arms.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('rob-kinematics', 4, 'A differential drive robot turns by:', ['Spinning wheels at different speeds', 'Steering the front wheel', 'Braking one side only', 'Lifting wheels'], 0, 'Speed difference creates rotation.', { knowledge: 1, reasoning: 1 }, 35),
  q('rob-kinematics', 5, 'An arm with 5 joints reaches a pose needing 6 DOF. The likely outcome is:', ['It cannot reach arbitrary poses in that space', 'It works fine', 'It moves faster', 'It loses power'], 0, 'Under-actuated arms can\'t reach every pose.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Actuation & Drives ����������������������������������������������������������������������������������������������������������
  q('rob-actuation', 1, 'A servo motor provides:', ['Controlled angular position', 'Uncontrolled spin', 'Heat only', 'Light'], 0, 'Servos hold commanded angles.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-actuation', 2, 'Gearboxes in robots trade:', ['Speed for torque', 'Weight for power', 'Colour for cost', 'Size for noise'], 0, 'Gears multiply torque at lower speed.', { knowledge: 1, reasoning: 1 }, 35),
  q('rob-actuation', 3, 'A stepper motor moves in:', ['Discrete steps', 'Continuous glide', 'Random jumps', 'No motion'], 0, 'Steppers index in fixed increments.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-actuation', 4, 'Stall torque is:', ['The torque at zero speed', 'The idle torque', 'The braking torque', 'Zero'], 0, 'Stall = maximum torque at no rotation.', { knowledge: 1, reasoning: 1 }, 35),
  q('rob-actuation', 5, 'A robot arm droops when lifting a load. The most direct fix is:', ['More torque or a counterbalance', 'Faster software', 'A bigger battery only', 'Loud warnings'], 0, 'Torque capacity and balancing carry loads.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Sensors & Perception ������������������������������������������������������������������������������������������������������
  q('rob-sensors', 1, 'An encoder measures:', ['Joint rotation', 'Temperature', 'Battery level', 'Colour'], 0, 'Encoders sense rotation/position.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-sensors', 2, 'A LIDAR sensor measures:', ['Distances using laser light', 'Sound levels', 'Humidity', 'Weight'], 0, 'LIDAR maps range with lasers.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-sensors', 3, 'An IMU combines:', ['Accelerometer and gyroscope', 'Camera and display', 'Motor and gear', 'Battery and charger'], 0, 'IMUs fuse inertial measurements.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-sensors', 4, 'Sensor fusion matters because:', ['Individual sensors are noisy and partial', 'Sensors are perfect', 'Robots have one sensor', 'Fusion saves money'], 0, 'Fusing complementary sensors improves estimates.', { knowledge: 1, reasoning: 1 }, 40),
  q('rob-sensors', 5, 'A robot\'s wheel encoder reports motion while the robot slides. The position estimate:', ['Drifts from reality', 'Stays exact', 'Improves', 'Reverses'], 0, 'Encoder dead-reckoning degrades with slip.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Control Systems ����������������������������������������������������������������������������������������������������������������
  q('rob-control', 1, 'A feedback controller uses:', ['Measured error to correct output', 'Only open-loop commands', 'Random noise', 'No inputs'], 0, 'Feedback closes the loop on error.', { knowledge: 1, reasoning: 1 }, 35),
  q('rob-control', 2, 'PID stands for:', ['Proportional-Integral-Derivative', 'Power-Input-Driver', 'Position-Integral-Dynamic', 'Process-Index-Data'], 0, 'PID is the classic controller trio.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-control', 3, 'A high P-gain with no D term often causes:', ['Oscillation', 'Perfect stability', 'No motion', 'Zero error always'], 0, 'Aggressive P alone overshoots and oscillates.', { knowledge: 1, reasoning: 1 }, 40),
  q('rob-control', 4, 'The D term dampens:', ['Oscillation by responding to error rate', 'All motion', 'Battery drain', 'Sensor noise only'], 0, 'Derivative acts on error change.', { knowledge: 1, reasoning: 1 }, 40),
  q('rob-control', 5, 'A line-following robot oscillates wildly at a corner. The best tuning response is:', ['Reduce P, increase D, then retest', 'Max out P', 'Remove the sensor', 'Run faster'], 0, 'Damping plus gain reduction stabilises tracking.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Embedded Robotics ������������������������������������������������������������������������������������������������������������
  q('rob-embedded', 1, 'Firmware is:', ['Software stored on the robot\'s hardware', 'The battery', 'The chassis', 'The remote'], 0, 'Firmware runs on embedded hardware.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-embedded', 2, 'A watchdog timer exists to:', ['Recover the robot after a crash', 'Measure speed', 'Charge the battery', 'Play sounds'], 0, 'Watchdogs reset hung systems.', { knowledge: 1, reasoning: 1 }, 35),
  q('rob-embedded', 3, 'PWM controls:', ['Motor speed via pulse width', 'Battery voltage', 'Sensor colour', 'Wi-Fi strength'], 0, 'PWM duty cycles set power.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-embedded', 4, 'Real-time constraints matter because:', ['Delayed control can crash the robot', 'Code runs faster', 'Wi-Fi is slow', 'Batteries last longer'], 0, 'Control loops need bounded latency.', { reasoning: 1, knowledge: 1 }, 40),
  q('rob-embedded', 5, 'A robot suddenly freezes mid-task and restarts. The most likely embedded cause is:', ['A crash caught by the watchdog', 'Slow Wi-Fi', 'Loud sound', 'Bright light'], 0, 'Watchdog resets imply software faults.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Inverse Kinematics & Planning ������������������������������������������������������������������������������������
  q('rob-kinematics-analysis', 1, 'Forward kinematics computes:', ['End-effector pose from joint angles', 'Joint angles from pose', 'Battery life', 'Motor torque'], 0, 'Forward kinematics maps joints �  pose.', { knowledge: 1, memory: 0.8 }, 35),
  q('rob-kinematics-analysis', 2, 'Inverse kinematics solves:', ['Joint angles for a desired pose', 'Pose from joint angles', 'Sensor errors', 'Path lengths'], 0, 'Inverse kinematics is the planning tool.', { knowledge: 1, memory: 0.8 }, 35),
  q('rob-kinematics-analysis', 3, 'A* search is used for:', ['Path planning on grids', 'Motor tuning', 'Battery charging', 'Colour detection'], 0, 'A* finds grid paths efficiently.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-kinematics-analysis', 4, 'A planned path runs through a wall. The planner must:', ['Replan with obstacles', 'Ignore the wall', 'Speed up', 'Turn off sensors'], 0, 'Obstacle-aware planning avoids collisions.', { reasoning: 1, knowledge: 1 }, 40),
  q('rob-kinematics-analysis', 5, 'A 6-DOF arm has multiple joint solutions for one pose. The engineer should:', ['Select by criteria like avoiding collisions', 'Pick any randomly', 'Reject the pose', 'Add more motors'], 0, 'Redundancy resolution chooses feasible solutions.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Autonomy & AI ��������������������������������������������������������������������������������������������������������������������
  q('rob-autonomy', 1, 'SLAM builds:', ['A map while localising the robot', 'A motor list', 'A battery plan', 'A colour chart'], 0, 'SLAM = simultaneous localisation and mapping.', { knowledge: 1, memory: 0.8 }, 30),
  q('rob-autonomy', 2, 'A robot navigating to a goal needs to know:', ['Where it is and where the goal is', 'Only the goal colour', 'The room size', 'Nothing'], 0, 'Localisation plus goal knowledge enables navigation.', { reasoning: 1, knowledge: 1 }, 40),
  q('rob-autonomy', 3, 'A robot explores a new room. The map is built:', ['Progressively from sensor data', 'Before entering', 'From the internet', 'Never'], 0, 'Exploration accumulates map data.', { knowledge: 1, reasoning: 1 }, 40),
  q('rob-autonomy', 4, 'Dynamic obstacles require the robot to:', ['Replan continuously', 'Stop permanently', 'Ignore them', 'Speed up'], 0, 'Reacting to motion demands replanning.', { reasoning: 1, knowledge: 1 }, 40),
  q('rob-autonomy', 5, 'A delivery robot consistently fails near glass walls. The most likely cause is:', ['Sensors misreading transparent surfaces', 'Slow motors', 'Empty battery', 'Loud alarms'], 0, 'Glass defeats LIDAR/ultrasonic perception.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Robotic System Design ����������������������������������������������������������������������������������������������������
  q('rob-design', 1, 'A robot\'s emergency stop must:', ['Stop motion reliably regardless of software state', 'Rely on Wi-Fi', 'Wait for a menu', 'Slow down gently'], 0, 'E-stops are hardware-independent safety.', { knowledge: 1, reasoning: 1 }, 35),
  q('rob-design', 2, 'Safety zones around industrial robots:', ['Keep people out of reach', 'Slow the internet', 'Cool motors', 'Save power'], 0, 'Zones and guards prevent contact.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('rob-design', 3, 'Modular robot design helps by:', ['Allowing subsystem swaps and reuse', 'Making it heavier', 'Hiding faults', 'Slowing builds'], 0, 'Modularity eases integration and maintenance.', { knowledge: 1, reasoning: 1 }, 40),
  q('rob-design', 4, 'Simulation before building helps:', ['Validate control and planning early', 'Replace all testing', 'Buy parts', 'Write manuals'], 0, 'Simulation de-risks development.', { knowledge: 1, reasoning: 1 }, 40),
  impossible('rob-design', 'A robot works in a clean lab but fails in a dusty, vibrating factory. Produce the reliability engineering analysis: rank the environmental failure modes, redesign sensing, control and mechanics for robustness, and specify the accelerated testing protocol that proves the design before deployment.', 'A complete answer ranks environmental failure modes (dust ingress, vibration-induced resonance, thermal drift, EMI, moisture), redesigns the system (sealed enclosures, vibration isolation, filtering and sensor redundancy, robust control), and specifies an accelerated test protocol (HALT or HASS) with pass criteria tied to field conditions.', 'reliability-analysis-and-test-protocol-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const robotics: R1SeedDomain = {
  slug: 'robotics-and-automation',
  stages: [
    st(1, 'Robot Anatomy', 'Kinematics and actuation.'),
    st(2, 'Perception & Control', 'Sensors and feedback control.'),
    st(3, 'Intelligence', 'Embedded systems, planning and autonomy.'),
    st(4, 'Systems Engineering', 'Design, safety and integration.'),
  ],
  skills: robSkills,
  questions: robQuestions,
};