import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

// ����������������������������������������������������������������������������������������������������������������������������������������������������������
// CORE DOMAINS � Mathematics, Physics, Chemistry
//
// These three domains already ship in migration 20260814000001 with 12 skills
// and 12 questions each (one per skill). This seed file carries the COMPLETE
// bank per the new (domain, skill, difficulty) contract: every skill gets the
// full difficulty ladder 1..5 (60 questions per domain). The 12 existing
// questions are reproduced verbatim so the generated migration can use
// ON CONFLICT (domain_id, skill_code, difficulty) DO NOTHING and never
// disturb the live rows.
// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const mathSkills = [
  sk('math-arithmetic-basics', 'Arithmetic Basics', 'Addition, subtraction, multiplication and division of whole numbers.', 1, 1),
  sk('math-fractions-decimals', 'Fractions & Decimals', 'Converting, comparing and operating with fractions and decimals.', 1, 2),
  sk('math-negative-numbers', 'Negative Numbers', 'Working with signed numbers on the number line.', 1, 3),
  sk('math-order-of-operations', 'Order of Operations', 'Applying PEMDAS and evaluating multi-step expressions.', 1, 4),
  sk('math-linear-expressions', 'Linear Expressions', 'Simplifying and evaluating linear algebraic expressions.', 2, 1),
  sk('math-solving-equations', 'Solving Equations', 'Solving linear equations in one variable.', 2, 2),
  sk('math-inequalities', 'Inequalities', 'Solving and graphing linear inequalities.', 2, 3),
  sk('math-functions-basics', 'Functions Basics', 'Function notation, inputs and outputs, and simple graphs.', 2, 4),
  sk('math-geometry-shapes', 'Geometry Shapes', 'Angles, triangles and basic polygon properties.', 3, 1),
  sk('math-area-perimeter', 'Area & Perimeter', 'Computing area and perimeter of common figures.', 3, 2),
  sk('math-ratios-proportions', 'Ratios & Proportions', 'Solving problems with ratios, rates and proportions.', 3, 3),
  sk('math-data-statistics', 'Data & Statistics', 'Mean, median, mode and interpreting data sets.', 3, 4),
];

const mathQuestions = [
  // Existing from 0001 ����������������������������������������������������������������������������������������������������������������
  q('math-arithmetic-basics', 1, 'What is 48 ÷ 6 � 2?', ['4', '8', '16', '24'], 1, 'Division and multiplication have equal precedence and are evaluated left to right: 48 ÷ 6 = 8, then 8 � 2 = 16.', { knowledge: 1, accuracy: 1, learning_speed: 0.6 }, 30),
  q('math-fractions-decimals', 1, 'Which is the largest?', ['0.35', '3/8', '0.4', '1/3'], 2, '0.4 = 0.400, 3/8 = 0.375, 1/3 �0� 0.333, 0.35 = 0.350. So 0.4 is the largest.', { knowledge: 1, reasoning: 0.7, accuracy: 1 }, 40),
  q('math-negative-numbers', 2, 'What is ��7 �� (��3)?', ['��10', '��4', '4', '10'], 1, 'Subtracting a negative is the same as adding: ��7 + 3 = ��4.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-order-of-operations', 2, 'Evaluate: 3 + 4 � 2²', ['14', '19', '28', '46'], 1, 'Exponent first: 2² = 4; multiply: 4 � 4 = 16; add: 3 + 16 = 19.', { knowledge: 1, reasoning: 0.8, accuracy: 1 }, 40),
  q('math-linear-expressions', 2, 'Simplify: 3(x + 2) �� x', ['2x + 6', '2x + 2', '3x + 6', 'x + 6'], 0, 'Distribute: 3x + 6 �� x = 2x + 6.', { knowledge: 1, reasoning: 0.9, accuracy: 1 }, 40),
  q('math-solving-equations', 3, 'Solve for x: 2x �� 5 = 11', ['3', '6', '8', '16'], 2, 'Add 5 to both sides: 2x = 16; divide by 2: x = 8.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-inequalities', 3, 'Solve: ��3x > 9', ['x > ��3', 'x < ��3', 'x > 3', 'x < 3'], 1, 'Dividing by a negative flips the inequality: x < ��3.', { knowledge: 1, reasoning: 1, adaptability: 0.7 }, 45),
  q('math-functions-basics', 3, 'If f(x) = 3x �� 1, what is f(4)?', ['7', '11', '12', '13'], 1, 'f(4) = 3(4) �� 1 = 12 �� 1 = 11.', { knowledge: 1, reasoning: 0.8, accuracy: 1 }, 40),
  q('math-geometry-shapes', 3, 'The angles of a triangle are 50° and 60°. What is the third angle?', ['50°', '60°', '70°', '80°'], 2, 'Angles in a triangle sum to 180°: 180 �� 50 �� 60 = 70°.', { knowledge: 1, accuracy: 1 }, 40),
  q('math-area-perimeter', 3, 'A rectangle is 7 cm long and 5 cm wide. What is its perimeter?', ['12 cm', '24 cm', '35 cm', '48 cm'], 1, 'Perimeter = 2 � (7 + 5) = 24 cm.', { knowledge: 1, accuracy: 1, learning_speed: 0.6 }, 40),
  q('math-ratios-proportions', 4, 'A recipe needs 3 cups of flour for 12 cookies. How much flour for 30 cookies?', ['5.5 cups', '6 cups', '7.5 cups', '9 cups'], 2, 'Ratio is 3:12 = 1:4, so for 30 cookies: 30 ÷ 4 = 7.5 cups.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 50),
  q('math-data-statistics', 4, 'What is the mean of 4, 8, 12 and 16?', ['8', '10', '12', '14'], 1, 'Sum = 40; 40 ÷ 4 = 10.', { knowledge: 1, accuracy: 1 }, 40),
  // ���� Arithmetic Basics: bands 2�5 ��������������������������������������������������������������������������������������
  q('math-arithmetic-basics', 2, 'What is 156 �� 89?', ['57', '67', '77', '87'], 1, '156 �� 89 = 67.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-arithmetic-basics', 3, 'A shop sells 8 packs of 12 eggs. How many eggs is that?', ['84', '92', '96', '108'], 2, '8 � 12 = 96 eggs.', { knowledge: 1, accuracy: 1 }, 35),
  q('math-arithmetic-basics', 4, 'Tom buys 3 items at 7.50 each and pays with a 25 note. How much change?', ['1.50', '2.00', '2.50', '3.50'], 2, 'Total = 3 � 7.50 = 22.50; change = 25 �� 22.50 = 2.50.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-arithmetic-basics', 5, 'In a class of 30, 2/5 are girls. How many more boys than girls?', ['6', '10', '12', '18'], 0, 'Girls = 2/5 � 30 = 12; boys = 18; difference = 6.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Fractions & Decimals: bands 2�5 ��������������������������������������������������������������������������������
  q('math-fractions-decimals', 2, 'What is 1/2 + 1/3?', ['2/5', '3/5', '5/6', '2/6'], 2, 'Common denominator 6: 3/6 + 2/6 = 5/6.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('math-fractions-decimals', 3, 'Write 3/8 as a decimal.', ['0.38', '0.375', '0.35', '3.8'], 1, '3 ÷ 8 = 0.375.', { knowledge: 1, accuracy: 1 }, 40),
  q('math-fractions-decimals', 4, 'Which is smaller: 0.09 or 1/11?', ['0.09', '1/11', 'They are equal', 'Cannot compare'], 0, '1/11 �0� 0.0909⬦, so 0.09 is smaller.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  q('math-fractions-decimals', 5, 'A bottle holds 1.5 L. How many 0.25 L glasses does it fill?', ['4', '5', '6', '8'], 2, '1.5 ÷ 0.25 = 6 glasses.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  // ���� Negative Numbers: bands 1, 3�5 ����������������������������������������������������������������������������������
  q('math-negative-numbers', 1, 'Which is the smallest?', ['��3', '0', '2', '5'], 0, '��3 is furthest left on the number line.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-negative-numbers', 3, 'What is (��4) � 3?', ['��12', '12', '��7', '7'], 0, 'Positive � negative gives a negative: ��12.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-negative-numbers', 4, 'The temperature falls from 5°C to ��7°C. How many degrees did it drop?', ['2', '7', '12', '��12'], 2, '5 �� (��7) = 12 degrees.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('math-negative-numbers', 5, 'What is ��18 ÷ (��3)?', ['��6', '6', '��15', '15'], 1, 'Dividing two negatives gives a positive: 6.', { knowledge: 1, accuracy: 1 }, 35),
  // ���� Order of Operations: bands 1, 3�5 ����������������������������������������������������������������������������
  q('math-order-of-operations', 1, 'What is 5 + 3 � 2?', ['16', '11', '13', '10'], 1, 'Multiplication first: 3 � 2 = 6; 5 + 6 = 11.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-order-of-operations', 3, 'Evaluate: (2 + 3) � 4 �� 6', ['14', '10', '18', '26'], 0, 'Brackets: 5; 5 � 4 = 20; 20 �� 6 = 14.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('math-order-of-operations', 4, 'Evaluate: 24 ÷ (2 + 4) � 2', ['4', '8', '6', '12'], 1, 'Brackets: 6; 24 ÷ 6 = 4; 4 � 2 = 8.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-order-of-operations', 5, 'Evaluate: 3 � 2³ �� 4 � 2', ['16', '40', '10', '8'], 0, 'Exponent: 2³ = 8; 3 � 8 = 24; 4 � 2 = 8; 24 �� 8 = 16.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Linear Expressions: bands 1, 3�5 ������������������������������������������������������������������������������
  q('math-linear-expressions', 1, 'Simplify: x + x', ['2x', 'x²', 'x + 2', '2x²'], 0, 'Two x\'s combine to 2x.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-linear-expressions', 3, 'Simplify: 4(2x �� 1) + 3', ['8x �� 1', '8x �� 4', '8x + 3', '6x + 3'], 0, '8x �� 4 + 3 = 8x �� 1.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-linear-expressions', 4, 'Simplify: 2(x �� 3) �� (x + 1)', ['x �� 7', 'x �� 5', '3x �� 7', 'x + 7'], 0, '2x �� 6 �� x �� 1 = x �� 7.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-linear-expressions', 5, 'If 3(x + 2) = 5x, what is x?', ['1.5', '2', '3', '6'], 2, '3x + 6 = 5x �  6 = 2x �  x = 3.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Solving Equations: bands 1, 2, 4, 5 ������������������������������������������������������������������������
  q('math-solving-equations', 1, 'Solve: x + 7 = 12', ['5', '19', '7', '12'], 0, 'x = 12 �� 7 = 5.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-solving-equations', 2, 'Solve: 4x = 28', ['7', '24', '28', '4'], 0, 'x = 28 ÷ 4 = 7.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-solving-equations', 4, 'Solve: 3(x �� 2) = 12', ['4', '6', '8', '18'], 1, 'x �� 2 = 4 �  x = 6.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-solving-equations', 5, 'Solve: x/3 + 2 = 5', ['1', '9', '3', '21'], 1, 'x/3 = 3 �  x = 9.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 50),
  // ���� Inequalities: bands 1, 2, 4, 5 ����������������������������������������������������������������������������������
  q('math-inequalities', 1, 'x > 4. Which value satisfies it?', ['5', '3', '4', '��2'], 0, '5 is greater than 4; 3, 4 and ��2 are not.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-inequalities', 2, 'Solve: x + 3 < 10', ['x < 7', 'x < 13', 'x > 7', 'x > 13'], 0, 'x < 10 �� 3 = 7.', { knowledge: 1, accuracy: 1 }, 35),
  q('math-inequalities', 4, 'Solve: 2x �� 1 �0� 7', ['x �0� 4', 'x �0� 3', 'x > 4', 'x �0� 8'], 0, '2x �0� 8 �  x �0� 4.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-inequalities', 5, 'Solve: 4 �� 2x �0� 10', ['x �0� ��3', 'x �0� ��3', 'x �0� 3', 'x �0� 3'], 0, '��2x �0� 6 �  divide by ��2 (flip): x �0� ��3.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Functions Basics: bands 1, 2, 4, 5 ��������������������������������������������������������������������������
  q('math-functions-basics', 1, 'If f(x) = x + 5, what is f(2)?', ['2', '5', '7', '10'], 2, 'f(2) = 2 + 5 = 7.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-functions-basics', 2, 'A function doubles its input. What does input 6 give?', ['3', '6', '12', '36'], 2, '2 � 6 = 12.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-functions-basics', 4, 'If f(x) = x² �� 1, what is f(3)?', ['5', '8', '9', '6'], 1, '3² = 9; 9 �� 1 = 8.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('math-functions-basics', 5, 'If f(x) = 2x + 1 and f(x) = 9, what is x?', ['4', '5', '9', '3'], 0, '2x + 1 = 9 �  2x = 8 �  x = 4.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Geometry Shapes: bands 1, 2, 4, 5 ����������������������������������������������������������������������������
  q('math-geometry-shapes', 1, 'How many sides does a hexagon have?', ['5', '6', '7', '8'], 1, 'Hexagons have six sides.', { knowledge: 1, memory: 0.8 }, 30),
  q('math-geometry-shapes', 2, 'A square has side 4 cm. What is its perimeter?', ['8', '12', '16', '20'], 2, '4 � 4 = 16 cm.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-geometry-shapes', 4, 'Two angles of a triangle are 40° and 90°. What is the third?', ['40°', '50°', '60°', '90°'], 1, '180 �� 40 �� 90 = 50°.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('math-geometry-shapes', 5, 'What is each interior angle of a regular pentagon?', ['72°', '90°', '108°', '120°'], 2, '(5 �� 2) � 180° ÷ 5 = 540° ÷ 5 = 108°.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Area & Perimeter: bands 1, 2, 4, 5 ��������������������������������������������������������������������������
  q('math-area-perimeter', 1, 'A square of side 3 cm has what area?', ['6 cm²', '9 cm²', '12 cm²', '3 cm²'], 1, '3 � 3 = 9 cm².', { knowledge: 1, accuracy: 1 }, 30),
  q('math-area-perimeter', 2, 'A rectangle is 6 cm by 4 cm. What is its area?', ['10', '20', '24', '48'], 2, '6 � 4 = 24 cm².', { knowledge: 1, accuracy: 1 }, 30),
  q('math-area-perimeter', 4, 'A rectangle has area 36 cm² and length 9 cm. What is its width?', ['4 cm', '6 cm', '9 cm', '27 cm'], 0, '36 ÷ 9 = 4 cm.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('math-area-perimeter', 5, 'A circle has radius 7 cm. Using Ϭ �0� 22/7, what is its area?', ['22 cm²', '44 cm²', '154 cm²', '308 cm²'], 2, 'Ϭr² = 22/7 � 7 � 7 = 154 cm².', { knowledge: 1, reasoning: 1, accuracy: 1 }, 50),
  // ���� Ratios & Proportions: bands 1, 2, 3, 5 ������������������������������������������������������������������
  q('math-ratios-proportions', 1, 'A map scale is 1:1000. 1 cm on the map represents how many cm on the ground?', ['10', '100', '1000', '10000'], 2, 'The scale 1:1000 means 1 cm �  1000 cm.', { knowledge: 1, accuracy: 1 }, 35),
  q('math-ratios-proportions', 2, 'A car travels 120 km in 2 hours. At the same speed, how far in 4 hours?', ['120 km', '240 km', '60 km', '360 km'], 1, 'Speed = 60 km/h; 4 � 60 = 240 km.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('math-ratios-proportions', 3, 'The ratio of boys to girls is 3:2. If there are 15 boys, how many girls?', ['10', '12', '8', '15'], 0, '3 parts = 15 �  1 part = 5 �  girls = 2 � 5 = 10.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('math-ratios-proportions', 5, 'Two numbers are in the ratio 2:5 and sum to 42. What is the larger?', ['12', '24', '30', '35'], 2, '7 parts = 42 �  1 part = 6 �  larger = 5 � 6 = 30.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Data & Statistics: bands 1, 2, 3, 5 ������������������������������������������������������������������������
  q('math-data-statistics', 1, 'What is the mode of 2, 3, 3, 4?', ['2', '3', '4', '5'], 1, '3 appears most often.', { knowledge: 1, memory: 0.8 }, 30),
  q('math-data-statistics', 2, 'What is the median of 3, 7, 9?', ['3', '7', '9', '6'], 1, 'The middle value of the sorted list is 7.', { knowledge: 1, accuracy: 1 }, 30),
  q('math-data-statistics', 3, 'The mean of five numbers is 8. What is their total?', ['8', '13', '40', '5'], 2, 'Mean � count = 8 � 5 = 40.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  impossible('math-data-statistics', 'A school district wants to know whether a new teaching method raises test scores. Design the study: state the hypothesis and population, specify sampling and assignment, identify the confounders you must control, and explain why correlation between method use and scores cannot prove causation. Then state the strongest conclusion the data could support.', 'A complete response states an explicit hypothesis and population; specifies random sampling and (ideally) random assignment; identifies plausible confounders (prior ability, teacher effects, school resources, selection into the method); explains why correlation is insufficient for causation; and hedges the conclusion accordingly. Partial credit for each solid element.', 'experimental-design-and-statistical-inference', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const mathematics: R1SeedDomain = {
  slug: 'mathematics',
  stages: [
    st(1, 'Foundations', 'Core arithmetic: numbers, fractions, negatives and order of operations.'),
    st(2, 'Algebra', 'Expressions, equations, inequalities and the start of functions.'),
    st(3, 'Geometry & Data', 'Shapes, measurement, ratios and statistics.'),
    st(4, 'Advanced', 'Capstone reasoning beyond the standard track.'),
  ],
  skills: mathSkills,
  questions: mathQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const phySkills = [
  sk('phy-speed-velocity', 'Speed & Velocity', 'Distance, speed and the vector nature of velocity.', 1, 1),
  sk('phy-acceleration', 'Acceleration', 'Rate of change of velocity and motion graphs.', 1, 2),
  sk('phy-forces-basics', 'Forces Basics', 'Net force, friction and free-body reasoning.', 1, 3),
  sk('phy-newton-laws', 'Newton\'s Laws', 'Applying the three laws of motion to real situations.', 1, 4),
  sk('phy-work-energy', 'Work & Energy', 'Work, kinetic energy and the work�energy relationship.', 2, 1),
  sk('phy-kinetic-potential', 'Kinetic & Potential', 'Gravitational potential energy and energy transformations.', 2, 2),
  sk('phy-conservation-energy', 'Conservation of Energy', 'Energy conservation in closed systems.', 2, 3),
  sk('phy-power', 'Power', 'Rate of doing work and power calculations.', 2, 4),
  sk('phy-wave-properties', 'Wave Properties', 'Wavelength, frequency, amplitude and wave speed.', 3, 1),
  sk('phy-sound-light', 'Sound & Light', 'Properties and behaviour of sound and light waves.', 3, 2),
  sk('phy-circuits-basics', 'Circuits Basics', 'Series and parallel circuits and current flow.', 3, 3),
  sk('phy-ohm-law', 'Ohm\'s Law', 'Voltage, current and resistance relationships.', 3, 4),
];

const phyQuestions = [
  // Existing from 0001 ����������������������������������������������������������������������������������������������������������������
  q('phy-speed-velocity', 1, 'A runner covers 100 m in 20 s. What is their average speed?', ['2 m/s', '5 m/s', '20 m/s', '200 m/s'], 1, 'Speed = distance ÷ time = 100 ÷ 20 = 5 m/s.', { knowledge: 1, accuracy: 1, learning_speed: 0.6 }, 35),
  q('phy-acceleration', 2, 'A car goes from rest to 20 m/s in 5 s. What is its acceleration?', ['2 m/s²', '4 m/s²', '5 m/s²', '100 m/s²'], 1, 'Acceleration = change in velocity ÷ time = 20 ÷ 5 = 4 m/s².', { knowledge: 1, reasoning: 0.8, accuracy: 1 }, 40),
  q('phy-forces-basics', 2, 'Two forces of 8 N and 3 N act in the same direction on a box. What is the net force?', ['5 N', '8 N', '11 N', '24 N'], 2, 'Same direction forces add: 8 + 3 = 11 N.', { knowledge: 1, reasoning: 0.8, accuracy: 1 }, 35),
  q('phy-newton-laws', 3, 'A rocket accelerates in empty space. Which law best explains that a force is needed to change its motion?', ['First law (inertia)', 'Second law (F = ma)', 'Third law (action�reaction)', 'Law of universal gravitation'], 0, 'The first law states an object stays at constant velocity unless a net force acts � a force is needed to change motion.', { knowledge: 1, reasoning: 1, confidence: 0.5 }, 45),
  q('phy-work-energy', 3, 'A force of 10 N moves an object 5 m in the direction of the force. How much work is done?', ['2 J', '5 J', '50 J', '500 J'], 2, 'Work = force � distance = 10 � 5 = 50 J.', { knowledge: 1, accuracy: 1 }, 40),
  q('phy-kinetic-potential', 3, 'A 2 kg ball is 10 m above the ground. What is its gravitational potential energy? (g = 10 m/s²)', ['20 J', '100 J', '200 J', '2000 J'], 2, 'PE = mgh = 2 � 10 � 10 = 200 J.', { knowledge: 1, reasoning: 0.8, accuracy: 1 }, 45),
  q('phy-conservation-energy', 4, 'A pendulum at its highest point has 8 J of potential energy. Ignoring friction, what is its kinetic energy at the lowest point?', ['0 J', '4 J', '8 J', '16 J'], 2, 'Energy is conserved: PE at the top becomes KE at the bottom, so 8 J.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('phy-power', 4, 'A machine does 600 J of work in 30 s. What is its power?', ['20 W', '30 W', '200 W', '18000 W'], 0, 'Power = work ÷ time = 600 ÷ 30 = 20 W.', { knowledge: 1, accuracy: 1 }, 40),
  q('phy-wave-properties', 3, 'A wave has a frequency of 5 Hz and wavelength 2 m. What is its speed?', ['0.4 m/s', '2.5 m/s', '7 m/s', '10 m/s'], 3, 'Wave speed = frequency � wavelength = 5 � 2 = 10 m/s.', { knowledge: 1, reasoning: 0.8, accuracy: 1 }, 45),
  q('phy-sound-light', 3, 'Which travels fastest in a vacuum?', ['Sound waves', 'Light waves', 'Both equally', 'Neither can travel in a vacuum'], 1, 'Light is an electromagnetic wave and travels through a vacuum; sound needs a medium.', { knowledge: 1, reasoning: 0.7 }, 40),
  q('phy-circuits-basics', 4, 'Two identical bulbs are connected in series to a battery. If one bulb burns out, what happens to the other?', ['It stays lit', 'It goes out', 'It gets brighter', 'It flickers'], 1, 'In a series circuit the current path is broken, so the other bulb goes out.', { knowledge: 1, reasoning: 1, adaptability: 0.6 }, 40),
  q('phy-ohm-law', 4, 'A 6 V battery drives a current of 2 A through a resistor. What is the resistance?', ['0.33 Ω', '3 Ω', '8 Ω', '12 Ω'], 1, 'R = V ÷ I = 6 ÷ 2 = 3 Ω.', { knowledge: 1, reasoning: 0.8, accuracy: 1 }, 40),
  // ���� Speed & Velocity: bands 2�5 ����������������������������������������������������������������������������������������
  q('phy-speed-velocity', 2, 'A car travels 60 km in 1.5 hours. What is its average speed?', ['40 km/h', '90 km/h', '60 km/h', '30 km/h'], 0, '60 ÷ 1.5 = 40 km/h.', { knowledge: 1, accuracy: 1 }, 35),
  q('phy-speed-velocity', 3, 'A cyclist rides 15 km north then 8 km south. What are distance and displacement?', ['Distance 23 km, displacement 7 km north', 'Distance 7 km, displacement 23 km', 'Both 15 km', 'Distance 23 km, displacement 23 km'], 0, 'Distance adds path length (23 km); displacement is the straight change in position (7 km north).', { reasoning: 1, knowledge: 1 }, 45),
  q('phy-speed-velocity', 4, 'A runner completes one 400 m lap in 50 s and ends where they started. What is their average velocity?', ['8 m/s', '0 m/s', '400 m/s', '16 m/s'], 1, 'Displacement is zero over the full lap, so average velocity is 0 m/s (speed is 8 m/s).', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  q('phy-speed-velocity', 5, 'A car accelerates uniformly from 10 m/s to 30 m/s over 4 s. What is its average speed during that time?', ['10 m/s', '20 m/s', '30 m/s', '40 m/s'], 1, 'Uniform acceleration �  average = (10 + 30)/2 = 20 m/s.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Acceleration: bands 1, 3�5 ������������������������������������������������������������������������������������������
  q('phy-acceleration', 1, 'Velocity is best described as:', ['Speed with a direction', 'Just speed', 'Distance travelled', 'Time taken'], 0, 'Velocity is a vector: speed plus direction.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-acceleration', 3, 'A ball rolls down a smooth slope, speeding up steadily. Its acceleration is:', ['Constant', 'Zero', 'Negative', 'Always changing'], 0, 'Uniform slope �  uniform increase in velocity �  constant acceleration.', { reasoning: 1, knowledge: 1 }, 35),
  q('phy-acceleration', 4, 'A train slows from 20 m/s to 10 m/s in 5 s. What is its acceleration?', ['��2 m/s²', '2 m/s²', '10 m/s²', '��10 m/s²'], 0, '(10 �� 20) ÷ 5 = ��2 m/s² � the negative sign means deceleration.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('phy-acceleration', 5, 'A car accelerates at 3 m/s² for 4 s from rest. What is its final velocity?', ['3 m/s', '7 m/s', '12 m/s', '48 m/s'], 2, 'v = u + at = 0 + 3 � 4 = 12 m/s.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  // ���� Forces Basics: bands 1, 3�5 ����������������������������������������������������������������������������������������
  q('phy-forces-basics', 1, 'Force is measured in:', ['Newtons', 'Joules', 'Watts', 'Kilograms'], 0, 'The newton (N) is the unit of force.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-forces-basics', 3, 'A 10 N force pushes right and a 7 N force pushes left. What is the net force?', ['3 N right', '17 N right', '3 N left', '7 N right'], 0, 'Opposite forces subtract: 10 �� 7 = 3 N to the right.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('phy-forces-basics', 4, 'A box slides at constant velocity across a floor. What is the net force on it?', ['Zero', 'Equal to its weight', 'Growing constantly', 'Unknown always'], 0, 'Constant velocity means no acceleration, so the net force is zero.', { reasoning: 1, knowledge: 1 }, 40),
  q('phy-forces-basics', 5, 'A 2 kg object experiences a net force of 6 N. What is its acceleration?', ['3 m/s²', '12 m/s²', '6 m/s²', '1.5 m/s²'], 0, 'a = F/m = 6 ÷ 2 = 3 m/s².', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  // ���� Newton''s Laws: bands 1, 2, 4, 5 ��������������������������������������������������������������������������������
  q('phy-newton-laws', 1, 'Which law says an object keeps moving at constant velocity unless a force acts?', ['First law', 'Second law', 'Third law', 'Law of gravitation'], 0, 'The first law is the law of inertia.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-newton-laws', 2, 'Pushing hard on a wall does not move it because:', ['The wall pushes back with an equal force', 'The wall has no mass', 'Friction is zero', 'The force is zero'], 0, 'The wall exerts an equal and opposite force � the third law.', { knowledge: 1, reasoning: 1 }, 35),
  q('phy-newton-laws', 4, 'A 60 kg astronaut weighs 600 N on Earth (g = 10). On the Moon (g = 1.6), their mass is:', ['60 kg', '96 kg', '600 kg', '96 N'], 0, 'Mass is invariant � it stays 60 kg; only weight changes.', { reasoning: 1, knowledge: 1 }, 45),
  q('phy-newton-laws', 5, 'A rocket ejects gas backward and moves forward. Which law explains the push?', ['Third law (action�reaction)', 'First law', 'Law of gravitation', 'None'], 0, 'The ejected gas pushes the rocket forward � equal and opposite forces.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Work & Energy: bands 1, 2, 4, 5 ��������������������������������������������������������������������������������
  q('phy-work-energy', 1, 'Work is done when a force:', ['Moves an object in the force\'s direction', 'Acts without moving anything', 'Acts against gravity only', 'Touches an object'], 0, 'Work requires displacement in the direction of the force.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-work-energy', 2, 'Energy is measured in:', ['Joules', 'Newtons', 'Watts', 'Seconds'], 0, 'The joule (J) is the unit of energy and work.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-work-energy', 4, 'A force of 20 N pushes a box 5 m while friction does 40 J of work. What is the net work done on the box?', ['60 J', '100 J', '40 J', '20 J'], 0, 'Push work = 20 � 5 = 100 J; minus friction = 60 J of net work.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  q('phy-work-energy', 5, 'A 2 kg object moves at 3 m/s. What is its kinetic energy?', ['9 J', '18 J', '6 J', '36 J'], 0, 'KE = ½mv² = ½ � 2 � 9 = 9 J.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 50),
  // ���� Kinetic & Potential: bands 1, 2, 4, 5 ��������������������������������������������������������������������
  q('phy-kinetic-potential', 1, 'A ball held high above the ground has:', ['Gravitational potential energy', 'Kinetic energy', 'Sound energy', 'No energy'], 0, 'Height gives gravitational potential energy.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-kinetic-potential', 2, 'A car moving along a flat road has:', ['Kinetic energy', 'Only potential energy', 'Chemical energy only', 'No energy'], 0, 'Motion gives kinetic energy.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-kinetic-potential', 4, 'A 4 kg object sits 5 m above the ground (g = 10). What is its potential energy?', ['200 J', '20 J', '100 J', '400 J'], 0, 'PE = 4 � 10 � 5 = 200 J.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('phy-kinetic-potential', 5, 'A 3 kg ball is dropped from 8 m. Ignoring air resistance, what is its kinetic energy just before hitting the ground?', ['240 J', '120 J', '80 J', '24 J'], 0, 'All PE converts to KE: 3 � 10 � 8 = 240 J.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Conservation of Energy: bands 1, 2, 3, 5 ��������������������������������������������������������������
  q('phy-conservation-energy', 1, 'In a closed system, energy:', ['Is conserved, changing form', 'Is lost over time', 'Appears from nowhere', 'Always stays kinetic'], 0, 'Energy transforms but is conserved.', { knowledge: 1, memory: 0.8 }, 35),
  q('phy-conservation-energy', 2, 'As a dropped ball falls, its potential energy:', ['Decreases as kinetic energy increases', 'Increases', 'Stays constant', 'Becomes heat only'], 0, 'PE converts into KE during the fall.', { knowledge: 1, reasoning: 1 }, 35),
  q('phy-conservation-energy', 3, 'A roller coaster at the top of its first hill has maximum:', ['Potential energy', 'Kinetic energy', 'Sound energy', 'Thermal energy'], 0, 'Maximum height means maximum gravitational PE.', { knowledge: 1, memory: 0.8 }, 40),
  q('phy-conservation-energy', 5, 'A pendulum has 5 J of total energy and 2 J of kinetic energy at one point. What is its potential energy there?', ['3 J', '2 J', '5 J', '7 J'], 0, 'Total = KE + PE �  PE = 5 �� 2 = 3 J.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Power: bands 1, 2, 3, 5 ������������������������������������������������������������������������������������������������
  q('phy-power', 1, 'Power is:', ['The rate of doing work', 'The total work done', 'Force � distance', 'Energy stored'], 0, 'Power = work ÷ time.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-power', 2, 'A device does 100 J of work in 10 s. What is its power?', ['10 W', '100 W', '1000 W', '0.1 W'], 0, '100 ÷ 10 = 10 W.', { knowledge: 1, accuracy: 1 }, 35),
  q('phy-power', 3, 'Two machines do the same work; machine A takes half the time. A\'s power is:', ['Twice machine B\'s', 'Equal to B\'s', 'Half of B\'s', 'Four times B\'s'], 0, 'Half the time for the same work doubles the power.', { reasoning: 1, knowledge: 1 }, 45),
  q('phy-power', 5, 'A lift raises 500 kg a height of 4 m in 2 s (g = 10). What is its power?', ['10,000 W', '1,000 W', '5,000 W', '20,000 W'], 0, 'Work = 500 � 10 � 4 = 20,000 J; power = 20,000 ÷ 2 = 10,000 W.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Wave Properties: bands 1, 2, 4, 5 ����������������������������������������������������������������������������
  q('phy-wave-properties', 1, 'Wavelength is:', ['The distance between successive crests', 'The wave height', 'The wave speed', 'The wave\'s loudness'], 0, 'Wavelength is the crest-to-crest distance.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-wave-properties', 2, 'Frequency is measured in:', ['Hertz', 'Joules', 'Metres', 'Watts'], 0, 'Hertz (Hz) counts cycles per second.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-wave-properties', 4, 'A wave travels at 300 m/s with wavelength 0.5 m. What is its frequency?', ['600 Hz', '150 Hz', '300 Hz', '60 Hz'], 0, 'f = v/λ = 300 ÷ 0.5 = 600 Hz.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('phy-wave-properties', 5, 'Doubling a wave\'s frequency halves its wavelength at the same speed. This follows from:', ['Speed = frequency � wavelength', 'Energy = mass � c²', 'Force = mass � acceleration', 'Power = work ÷ time'], 0, 'v = fλ ties frequency and wavelength together.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Sound & Light: bands 1, 2, 4, 5 ��������������������������������������������������������������������������������
  q('phy-sound-light', 1, 'Sound waves travel through:', ['Air and other media', 'Only a vacuum', 'Nothing at all', 'Only water'], 0, 'Sound needs a medium to travel.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-sound-light', 2, 'The loudness of a sound depends mainly on its:', ['Amplitude', 'Wavelength', 'Speed', 'Frequency only'], 0, 'Larger amplitude �  louder sound.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-sound-light', 4, 'You see lightning before you hear its thunder because:', ['Light travels much faster than sound', 'Sound stops travelling', 'Light is louder', 'Thunder arrives early'], 0, 'Light outruns sound by a huge margin.', { knowledge: 1, reasoning: 1 }, 35),
  q('phy-sound-light', 5, 'The pitch of a note is determined by its:', ['Frequency', 'Amplitude', 'Speed', 'Volume'], 0, 'Higher frequency �  higher pitch.', { knowledge: 1, memory: 0.8 }, 30),
  // ���� Circuits Basics: bands 1, 2, 3, 5 ����������������������������������������������������������������������������
  q('phy-circuits-basics', 1, 'For current to flow, a circuit needs:', ['A complete loop from source and back', 'Only a battery', 'Only a bulb', 'A switch'], 0, 'A closed path is required for current.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-circuits-basics', 2, 'In a parallel circuit, if one bulb burns out, the others:', ['Stay lit', 'Go out', 'Get hotter only', 'Flicker'], 0, 'Parallel branches keep their own complete paths.', { knowledge: 1, reasoning: 1 }, 35),
  q('phy-circuits-basics', 3, 'Two identical bulbs in parallel draw:', ['More total current than one bulb', 'Less current than one', 'No current', 'The same always'], 0, 'Each branch adds its own current draw.', { reasoning: 1, knowledge: 1 }, 40),
  q('phy-circuits-basics', 5, 'A 12 V battery drives 2 A through two identical resistors in series. What is the voltage across each resistor?', ['6 V', '12 V', '24 V', '2 V'], 0, 'Series voltage divides equally: 12 ÷ 2 = 6 V each.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Ohm''s Law: bands 1, 2, 3, 5 ����������������������������������������������������������������������������������������
  q('phy-ohm-law', 1, 'Ohm\'s law relates:', ['Voltage, current and resistance', 'Force, mass and acceleration', 'Power and energy', 'Speed and time'], 0, 'V = IR ties the three circuit quantities.', { knowledge: 1, memory: 0.8 }, 30),
  q('phy-ohm-law', 2, 'A 10 Ω resistor carries 2 A. What voltage is across it?', ['20 V', '5 V', '12 V', '10 V'], 0, 'V = 2 � 10 = 20 V.', { knowledge: 1, accuracy: 1 }, 35),
  q('phy-ohm-law', 3, 'A 6 V battery is connected to a 3 Ω resistor. What current flows?', ['2 A', '0.5 A', '18 A', '3 A'], 0, 'I = V/R = 6 ÷ 3 = 2 A.', { knowledge: 1, accuracy: 1 }, 40),
  impossible('phy-ohm-law', 'A long wire carries a steady current. In the normal state a voltage exists across the wire; in the superconducting state it vanishes. Explain both regimes at the level of electric fields and charge drift, give the energy argument that forbids Joule heating in a steady supercurrent, and propose a measurement that would convince you the wire is truly superconducting.', 'Strong answers distinguish the electric field inside the conductor (E = rho*J in the normal state, zero in steady superconducting state), explain how zero resistance follows from the absence of scattering, give the energy conservation argument (persistent current without dissipation), and propose a credible measurement (persistent-current decay over long times, or the Meissner effect).', 'multi-step-physical-reasoning-and-measurement-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const physics: R1SeedDomain = {
  slug: 'physics',
  stages: [
    st(1, 'Motion', 'Speed, velocity, acceleration and Newton\'s laws.'),
    st(2, 'Energy', 'Work, energy forms and conservation.'),
    st(3, 'Waves & Electricity', 'Wave behaviour, sound, light and basic circuits.'),
    st(4, 'Advanced', 'Capstone reasoning beyond the standard track.'),
  ],
  skills: phySkills,
  questions: phyQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const cheSkills = [
  sk('che-states-matter', 'States of Matter', 'Solids, liquids and gases and particle behaviour.', 1, 1),
  sk('che-mixtures-solutions', 'Mixtures & Solutions', 'Separating mixtures and understanding solutions.', 1, 2),
  sk('che-physical-chemical-changes', 'Physical vs Chemical Change', 'Distinguishing physical and chemical changes.', 1, 3),
  sk('che-density', 'Density', 'Mass, volume and density relationships.', 1, 4),
  sk('che-atomic-structure', 'Atomic Structure', 'Protons, neutrons, electrons and atomic number.', 2, 1),
  sk('che-periodic-table', 'Periodic Table', 'Groups, periods and element organisation.', 2, 2),
  sk('che-bonding', 'Bonding', 'Ionic and covalent bonds and electron transfer.', 2, 3),
  sk('che-chemical-formulas', 'Chemical Formulas', 'Reading and writing chemical formulas.', 2, 4),
  sk('che-reaction-types', 'Reaction Types', 'Synthesis, decomposition and displacement reactions.', 3, 1),
  sk('che-balancing-equations', 'Balancing Equations', 'Conservation of mass when balancing reactions.', 3, 2),
  sk('che-mole-concepts', 'Mole Concepts', 'The mole, molar mass and Avogadro\'s number.', 3, 3),
  sk('che-stoichiometry', 'Stoichiometry', 'Quantitative relationships in reactions.', 3, 4),
];

const cheQuestions = [
  // Existing from 0001 ����������������������������������������������������������������������������������������������������������������
  q('che-states-matter', 1, 'Which state has a definite shape and a definite volume?', ['Solid', 'Liquid', 'Gas', 'Plasma'], 0, 'Solids keep both shape and volume because their particles are tightly packed.', { knowledge: 1, accuracy: 1 }, 30),
  q('che-mixtures-solutions', 2, 'Which method best separates a mixture of salt dissolved in water?', ['Filtration', 'Evaporation', 'Magnetism', 'Decanting'], 1, 'Salt is dissolved � evaporating the water leaves the salt behind.', { knowledge: 1, reasoning: 0.9 }, 40),
  q('che-physical-chemical-changes', 2, 'Which is a chemical change?', ['Melting ice', 'Rusting iron', 'Cutting paper', 'Dissolving sugar'], 1, 'Rusting forms a new substance (iron oxide); the others only change form or arrangement.', { knowledge: 1, reasoning: 0.9 }, 40),
  q('che-density', 2, 'An object has a mass of 40 g and a volume of 8 cm³. What is its density?', ['0.2 g/cm³', '5 g/cm³', '32 g/cm³', '320 g/cm³'], 1, 'Density = mass ÷ volume = 40 ÷ 8 = 5 g/cm³.', { knowledge: 1, accuracy: 1 }, 40),
  q('che-atomic-structure', 3, 'An atom has 6 protons and 7 neutrons. What is its atomic number?', ['6', '7', '13', 'Not enough information'], 0, 'The atomic number equals the number of protons (6).', { knowledge: 1, accuracy: 1, memory: 1 }, 35),
  q('che-periodic-table', 3, 'Elements in the same group of the periodic table share what property?', ['Same number of electron shells', 'Same number of valence electrons', 'Same atomic mass', 'Same atomic number'], 1, 'Elements in a group have the same number of valence electrons, giving similar chemistry.', { knowledge: 1, reasoning: 0.8, memory: 1 }, 40),
  q('che-bonding', 3, 'A metal atom transfers an electron to a non-metal atom. What type of bond forms?', ['Covalent', 'Ionic', 'Metallic', 'Hydrogen'], 1, 'Electron transfer between a metal and non-metal forms an ionic bond.', { knowledge: 1, reasoning: 0.8 }, 40),
  q('che-chemical-formulas', 4, 'How many oxygen atoms are in one molecule of Ca(NO��)�?', ['2', '3', '6', '8'], 2, 'The subscript 2 applies to the whole nitrate group: 2 � 3 = 6 oxygen atoms.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 50),
  q('che-reaction-types', 3, 'A + B �  AB is an example of which reaction type?', ['Decomposition', 'Synthesis', 'Single displacement', 'Combustion'], 1, 'Two reactants combining into one product is a synthesis reaction.', { knowledge: 1, accuracy: 1 }, 35),
  q('che-balancing-equations', 4, 'Balance: H� + O� �  H�O. What coefficient makes oxygen balance?', ['1', '2', '3', '4'], 1, '2 H� + O� �  2 H�O: four H and two O on each side.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 50),
  q('che-mole-concepts', 4, 'Approximately how many particles are in one mole of any substance?', ['6.02 � 10²³', '3.00 � 10⁸', '1.38 � 10⁻²³', '9.81 � 10¹'], 0, 'Avogadro\'s number, 6.02 � 10²³, defines one mole.', { knowledge: 1, memory: 1 }, 35),
  impossible('che-stoichiometry', 'A student combusts 1.000 g of an unknown hydrocarbon and collects 3.14 g of CO2 and 1.29 g of H2O. Determine the empirical formula, propose the molecular formula if the molar mass is about 84 g/mol, write the balanced combustion equation, then identify the single largest source of experimental error and how you would reduce it.', 'Requires: mole conversion via n = m/M; carbon and hydrogen masses derived from CO2 and H2O; oxygen mass by difference; empirical formula C6H12; molecular formula consistent with M about 84 (C6H12); balanced equation C6H12 + 9 O2 -> 6 CO2 + 6 H2O; and an error analysis (incomplete combustion, water absorption from atmosphere, mass measurement precision).', 'multi-step-quantitative-reasoning-and-error-analysis', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
  // ���� States of Matter: bands 2�5 ����������������������������������������������������������������������������������������
  q('che-states-matter', 2, 'Particles in a gas are:', ['Far apart and moving freely', 'Tightly packed and fixed', 'Touching but sliding', 'Still and packed'], 0, 'Gas particles spread out and move freely.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-states-matter', 3, 'Evaporation takes place:', ['At the liquid surface at any temperature', 'Only at boiling point', 'Only in solids', 'Only under pressure'], 0, 'Evaporation is a surface process at any temperature.', { knowledge: 1, reasoning: 1 }, 35),
  q('che-states-matter', 4, 'Heating a solid until it melts works because the particles:', ['Gain energy and break free of fixed positions', 'Lose energy', 'Stop moving', 'Become heavier'], 0, 'Added energy overcomes the forces holding the solid lattice.', { reasoning: 1, knowledge: 1 }, 40),
  q('che-states-matter', 5, 'Steam at 100°C causes worse burns than water at 100°C because steam:', ['Carries extra latent heat when condensing', 'Is hotter', 'Has more mass', 'Is denser'], 0, 'Condensation releases latent heat onto the skin.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Mixtures & Solutions: bands 1, 3�5 ��������������������������������������������������������������������������
  q('che-mixtures-solutions', 1, 'A mixture is:', ['Substances that are not chemically joined', 'A new compound', 'Pure elements only', 'A reaction product'], 0, 'Mixtures keep the identities of their components.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-mixtures-solutions', 3, 'Which can be separated by filtration?', ['Sand in water', 'Salt in water', 'Sugar in water', 'Gas in air'], 0, 'Filtration removes insoluble solids; the others are dissolved.', { reasoning: 1, knowledge: 1 }, 35),
  q('che-mixtures-solutions', 4, 'A solution is saturated when:', ['No more solute can dissolve', 'All solute sinks', 'It starts boiling', 'It is cold'], 0, 'Saturation is the solubility limit at a given temperature.', { knowledge: 1, memory: 0.8 }, 40),
  q('che-mixtures-solutions', 5, 'Distillation separates liquids mainly by:', ['Differences in boiling point', 'Colour', 'Weight', 'Density alone'], 0, 'Components boil off at different temperatures.', { knowledge: 1, reasoning: 1 }, 45),
  // ���� Physical vs Chemical Change: bands 1, 3�5 ������������������������������������������������������������
  q('che-physical-chemical-changes', 1, 'Which is a physical change?', ['Melting chocolate', 'Burning wood', 'Frying an egg', 'Milk souring'], 0, 'Melting changes state only � no new substance forms.', { knowledge: 1, reasoning: 1 }, 30),
  q('che-physical-chemical-changes', 3, 'A clear sign of a chemical change is:', ['A new substance forming', 'A shape change', 'A size change', 'Evaporation'], 0, 'New products with new properties mark chemical change.', { knowledge: 1, memory: 0.8 }, 35),
  q('che-physical-chemical-changes', 4, 'Baking a cake is a chemical change because:', ['New substances form and cannot be reversed', 'It smells good', 'It rises', 'It is hot'], 0, 'Browning and setting create irreversible products.', { reasoning: 1, knowledge: 1 }, 40),
  q('che-physical-chemical-changes', 5, 'Dissolving sugar in water is a physical change because:', ['The sugar can be recovered unchanged', 'It disappears', 'It reacts with water', 'It heats up'], 0, 'Evaporation restores the original sugar � no new substance.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Density: bands 1, 3�5 ����������������������������������������������������������������������������������������������������
  q('che-density', 1, 'Density is:', ['Mass per unit volume', 'Volume per unit mass', 'Weight', 'Purity'], 0, 'Density = mass ÷ volume.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-density', 3, 'Two immiscible liquids of density 1.5 g/cm³ and 0.8 g/cm³ are combined. The denser one:', ['Sinks below', 'Floats on top', 'Mixes evenly instantly', 'Evaporates'], 0, 'Denser liquids settle beneath lighter ones.', { knowledge: 1, reasoning: 1 }, 35),
  q('che-density', 4, 'An object floats in a fluid when its density is:', ['Less than the fluid\'s', 'Greater than the fluid\'s', 'Zero', 'Very high'], 0, 'Floating requires the object to displace its own weight.', { knowledge: 1, reasoning: 1 }, 35),
  q('che-density', 5, 'A metal block has mass 270 g and volume 100 cm³. What is its density?', ['2.7 g/cm³', '27 g/cm³', '0.37 g/cm³', '270 g/cm³'], 0, '270 ÷ 100 = 2.7 g/cm³.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  // ���� Atomic Structure: bands 1, 2, 4, 5 ��������������������������������������������������������������������������
  q('che-atomic-structure', 1, 'Protons carry a:', ['Positive charge', 'Negative charge', 'Neutral charge', 'Zero charge'], 0, 'Protons are positively charged.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-atomic-structure', 2, 'Electrons are found:', ['Around the nucleus', 'Only in the nucleus', 'At the atom\'s edge', 'Nowhere'], 0, 'Electrons occupy shells around the nucleus.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-atomic-structure', 4, 'An atom has 11 protons and 12 neutrons. What is its mass number?', ['11', '12', '23', '1'], 2, 'Mass number = protons + neutrons = 11 + 12 = 23.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('che-atomic-structure', 5, 'An ion has 11 protons and 10 electrons. What is its charge?', ['+1', '��1', '0', '+11'], 0, 'One more proton than electrons gives a +1 charge.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 45),
  // ���� Periodic Table: bands 1, 2, 4, 5 ������������������������������������������������������������������������������
  q('che-periodic-table', 1, 'Elements are arranged in the periodic table by:', ['Atomic number', 'Alphabet', 'Density', 'Discovery date'], 0, 'Modern tables order by proton count.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-periodic-table', 2, 'A horizontal row of the periodic table is called a:', ['Period', 'Group', 'Block', 'Series'], 0, 'Rows are periods; columns are groups.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-periodic-table', 4, 'Going down a group, elements generally:', ['Increase in atomic size', 'Decrease in size', 'Become lighter', 'React identically'], 0, 'New electron shells make atoms larger down a group.', { reasoning: 1, knowledge: 1 }, 40),
  q('che-periodic-table', 5, 'An element is in group 2, period 3. Which statement is correct?', ['3 electron shells and 2 valence electrons', '2 shells and 3 valence electrons', '3 shells and 3 valence electrons', '2 shells and 2 valence electrons'], 0, 'Period = shells; group = valence electrons.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Bonding: bands 1, 2, 4, 5 ��������������������������������������������������������������������������������������������
  q('che-bonding', 1, 'Atoms form bonds to become:', ['More stable', 'Heavier', 'Lighter', 'Colourful'], 0, 'Bonding fills electron shells to reach stability.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-bonding', 2, 'Covalent bonding involves:', ['Shared electrons', 'Transferred electrons', 'Shared protons', 'Shared neutrons'], 0, 'Covalent bonds share electron pairs.', { knowledge: 1, memory: 0.8 }, 35),
  q('che-bonding', 4, 'Water (H�O) contains:', ['Two covalent bonds', 'Ionic bonds', 'Metallic bonds', 'No bonds'], 0, 'Each hydrogen shares electrons with oxygen � covalent.', { knowledge: 1, reasoning: 1 }, 40),
  q('che-bonding', 5, 'A substance conducts electricity when molten but not as a solid. It most likely has:', ['Ionic bonding', 'Covalent bonding', 'Metallic bonding', 'No bonding'], 0, 'Ionic solids only conduct when ions are free to move.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Chemical Formulas: bands 1, 2, 3, 5 ������������������������������������������������������������������������
  q('che-chemical-formulas', 1, 'In H�O, the subscript 2 means:', ['Two hydrogen atoms', 'Two water molecules', 'Two oxygen atoms', 'Two bonds'], 0, 'Subscripts count atoms within one molecule.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-chemical-formulas', 2, 'CO� contains:', ['One carbon and two oxygen atoms', 'Two carbon and one oxygen', 'Two of each', 'One of each'], 0, 'Carbon dioxide: one C, two O.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-chemical-formulas', 3, 'Which formula shows two molecules of water?', ['2H�O', 'H�O�', 'H�O�', '2HO'], 0, 'The coefficient 2 multiplies the whole molecule.', { knowledge: 1, reasoning: 1 }, 35),
  q('che-chemical-formulas', 5, 'How many atoms in total are in one unit of Mg(NO��)�?', ['6', '7', '8', '9'], 3, '1 Mg + 2 � (1 N + 3 O) = 1 + 2 + 6 = 9 atoms.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Reaction Types: bands 1, 2, 4, 5 ������������������������������������������������������������������������������
  q('che-reaction-types', 1, 'In a decomposition reaction, one reactant:', ['Breaks into two or more products', 'Combines with another', 'Replaces an element', 'Does nothing'], 0, 'Decomposition splits compounds apart.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-reaction-types', 2, 'Burning a fuel is an example of:', ['Combustion', 'Synthesis only', 'Neutralisation', 'Sublimation'], 0, 'Combustion burns fuels with oxygen.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-reaction-types', 4, 'An acid reacting with a base produces:', ['Salt and water', 'More acid', 'Gas and metal', 'Nothing'], 0, 'Neutralisation yields salt and water.', { knowledge: 1, memory: 0.8 }, 35),
  q('che-reaction-types', 5, 'In a single displacement reaction, a more reactive metal:', ['Replaces a less reactive one in a compound', 'Sinks to the bottom', 'Acts as a catalyst', 'Forms an alloy'], 0, 'Reactivity series drives displacement.', { knowledge: 1, reasoning: 1 }, 45),
  // ���� Balancing Equations: bands 1, 2, 3, 5 ��������������������������������������������������������������������
  q('che-balancing-equations', 1, 'Balancing a chemical equation follows:', ['Conservation of mass', 'Conservation of energy', 'Volume change', 'Colour change'], 0, 'Atoms are neither created nor destroyed.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-balancing-equations', 2, 'In N� + 3H� �  2NH��, how many hydrogen atoms are on each side?', ['6', '3', '2', '8'], 0, '3 � 2 = 6 on the left; 2 � 3 = 6 on the right.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('che-balancing-equations', 3, 'Balance: Mg + O� �  MgO. What coefficient is needed on MgO?', ['1', '2', '3', '4'], 1, '2Mg + O� �  2MgO balances both sides.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('che-balancing-equations', 5, 'Balance: C��H�� + O� �  CO� + H�O. What coefficient is needed on O�?', ['5', '3', '7', '4'], 0, 'C��H�� + 5O� �  3CO� + 4H�O balances oxygen at 10.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 55),
  // ���� Mole Concepts: bands 1, 2, 3, 5 ��������������������������������������������������������������������������������
  q('che-mole-concepts', 1, 'The mole measures:', ['Amount of substance', 'Mass', 'Volume', 'Temperature'], 0, 'The mole counts particles.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-mole-concepts', 2, 'The molar mass of water (H = 1, O = 16) is:', ['18 g/mol', '16 g/mol', '17 g/mol', '20 g/mol'], 0, '2 � 1 + 16 = 18 g/mol.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('che-mole-concepts', 3, 'How many moles are in 44 g of CO� (molar mass 44 g/mol)?', ['1', '2', '0.5', '44'], 0, '44 ÷ 44 = 1 mol.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 40),
  q('che-mole-concepts', 5, 'How many moles are in 3.01 � 10²⁴ molecules (Avogadro = 6.02 � 10²³)?', ['5', '0.5', '3', '10'], 0, '3.01 � 10²⁴ ÷ 6.02 � 10²³ = 5 mol.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Stoichiometry: bands 1�4 ����������������������������������������������������������������������������������������������
  q('che-stoichiometry', 1, 'Stoichiometry uses balanced equations to find:', ['Amounts of reactants and products', 'Colours', 'Temperatures', 'States only'], 0, 'Ratios from equations drive the calculations.', { knowledge: 1, memory: 0.8 }, 30),
  q('che-stoichiometry', 2, '2H� + O� �  2H�O. From 2 mol of H�, how many moles of water form?', ['2', '1', '4', '0.5'], 0, 'H�:H�O ratio is 1:1.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 35),
  q('che-stoichiometry', 3, '2H� + O� �  2H�O. From 3 mol of O�, how many moles of water form?', ['6', '3', '2', '9'], 1, 'O�:H�O ratio is 1:2 �  3 � 2 = 6 mol.', { knowledge: 1, reasoning: 1, accuracy: 1 }, 45),
  q('che-stoichiometry', 4, '2H� + O� �  2H�O. With 4 mol H� and 3 mol O�, which is the limiting reactant?', ['H�', 'O�', 'Neither', 'Both'], 0, '4 mol H� needs only 2 mol O� � O� is in excess, H� limits.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 55),
];

export const chemistry: R1SeedDomain = {
  slug: 'chemistry',
  stages: [
    st(1, 'Matter', 'States of matter, mixtures and physical vs chemical change.'),
    st(2, 'Atoms', 'Atomic structure, the periodic table, bonding and formulas.'),
    st(3, 'Reactions', 'Reaction types, balancing, moles and stoichiometry.'),
    st(4, 'Advanced', 'Capstone reasoning beyond the standard track.'),
  ],
  skills: cheSkills,
  questions: cheQuestions,
};