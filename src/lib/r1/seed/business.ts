import { q, sk, st, impossible, type R1SeedDomain } from './types.ts';

const ecoSkills = [
  sk('eco-micro-basics', 'Microeconomic Fundamentals', 'Supply, demand and market equilibrium.', 1, 1),
  sk('eco-elasticity', 'Elasticity', 'Responsiveness of demand and supply.', 1, 2),
  sk('eco-producer-behaviour', 'Producer Behaviour', 'Costs, production and firm decisions.', 2, 1),
  sk('eco-market-structures', 'Market Structures', 'Competition, monopoly and market power.', 2, 2),
  sk('eco-macro-basics', 'Macroeconomic Fundamentals', 'GDP, inflation, unemployment and growth.', 3, 1),
  sk('eco-fiscal-monetary', 'Fiscal & Monetary Policy', 'Government and central bank tools.', 3, 2),
  sk('eco-international', 'International Economics', 'Trade, exchange rates and global flows.', 4, 1),
  sk('eco-public-choice', 'Public Economics & Behavioural Insights', 'Externalities, public goods and incentives.', 4, 2),
];

const ecoQuestions = [
  // ���� Microeconomic Fundamentals ������������������������������������������������������������������������������������������
  q('eco-micro-basics', 1, 'The law of demand states that, other things equal, as price rises:', ['Quantity demanded falls', 'Quantity demanded rises', 'Demand is constant', 'Supply falls'], 0, 'Higher prices reduce quantity demanded.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-micro-basics', 2, 'At market equilibrium:', ['Quantity demanded equals quantity supplied', 'Price is zero', 'Supply exceeds everything', 'Demand is infinite'], 0, 'Equilibrium clears the market.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('eco-micro-basics', 3, 'A price ceiling below equilibrium creates:', ['A shortage', 'A surplus', 'No effect', 'Inflation'], 0, 'Caps below equilibrium cause excess demand.', { knowledge: 1, reasoning: 1 }, 40),
  q('eco-micro-basics', 4, 'Coffee and sugar are often:', ['Complements', 'Substitutes', 'Inferior', 'Public goods'], 0, 'Complements are consumed together.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-micro-basics', 5, 'A rise in the price of tea increases demand for coffee because the goods are:', ['Substitutes', 'Complements', 'Unrelated', 'Inferior'], 0, 'Substitutes shift demand when cross prices move.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Elasticity ��������������������������������������������������������������������������������������������������������������������������
  q('eco-elasticity', 1, 'Price elasticity of demand measures:', ['Responsiveness of quantity to price', 'Market size', 'Firm profits', 'Tax levels'], 0, 'Elasticity quantifies responsiveness.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-elasticity', 2, 'Demand for insulin is:', ['Inelastic', 'Perfectly elastic', 'Elastic', 'Zero'], 0, 'Life-saving goods resist price response.', { knowledge: 1, reasoning: 1 }, 35),
  q('eco-elasticity', 3, 'If elasticity = 2, a 10% price rise reduces quantity by:', ['20%', '10%', '5%', '2%'], 0, '2 � 10% = 20%.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  q('eco-elasticity', 4, 'When demand is elastic, a price increase:', ['Reduces total revenue', 'Raises total revenue', 'Leaves revenue unchanged', 'Doubles revenue'], 0, 'Elastic demand: quantity falls proportionally more.', { knowledge: 1, reasoning: 1 }, 45),
  q('eco-elasticity', 5, 'A firm raises prices 5% and revenue rises. Demand is:', ['Inelastic', 'Elastic', 'Unit elastic', 'Infinite'], 0, 'Revenue rising with price implies inelasticity.', { reasoning: 1, knowledge: 1, accuracy: 0.6 }, 45),
  // ���� Producer Behaviour ����������������������������������������������������������������������������������������������������������
  q('eco-producer-behaviour', 1, 'Fixed costs:', ['Do not change with output', 'Grow with output', 'Are always zero', 'Equal variable costs'], 0, 'Fixed costs are output-invariant.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-producer-behaviour', 2, 'Marginal cost is:', ['The cost of one more unit', 'Total cost', 'Average cost', 'Sunk cost'], 0, 'Marginal cost is incremental.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-producer-behaviour', 3, 'A bakery\'s rent is a:', ['Fixed cost', 'Variable cost', 'Marginal cost', 'Sunk cost only'], 0, 'Rent does not vary with output.', { knowledge: 1, reasoning: 1 }, 30),
  q('eco-producer-behaviour', 4, 'A firm maximises profit where:', ['Marginal revenue equals marginal cost', 'Total cost is lowest', 'Price is lowest', 'Output is highest'], 0, 'MR = MC is the profit rule.', { knowledge: 1, memory: 0.8 }, 35),
  q('eco-producer-behaviour', 5, 'A firm keeps producing while price covers average variable cost but not average total cost because:', ['It loses less than shutting down', 'It loses more', 'Fixed costs vanish', 'Demand doubles'], 0, 'Producing covers some fixed cost � losses shrink.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Market Structures ������������������������������������������������������������������������������������������������������������
  q('eco-market-structures', 1, 'In perfect competition, firms are:', ['Price takers', 'Price setters', 'Monopolists', 'Regulators'], 0, 'Many sellers make price exogenous.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-market-structures', 2, 'A monopoly faces:', ['The whole market demand curve', 'No demand', 'Perfectly elastic demand', 'Infinite supply'], 0, 'Monopoly demand equals market demand.', { knowledge: 1, reasoning: 1 }, 35),
  q('eco-market-structures', 3, 'Barriers to entry sustain:', ['Monopoly power', 'Perfect competition', 'Zero profits', 'Entry always'], 0, 'Barriers protect incumbents.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-market-structures', 4, 'A cartel sets:', ['Coordinated prices or output', 'Free-market prices', 'Taxes', 'Wages'], 0, 'Cartels coordinate to raise prices.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('eco-market-structures', 5, 'Two firms each would earn more by cooperating but both defect to earn even more individually. This is:', ['A prisoner\'s dilemma', 'Perfect competition', 'A natural monopoly', 'A public good'], 0, 'Strategic tension leads to suboptimal outcomes.', { reasoning: 1, knowledge: 1, memory: 0.6 }, 50),
  // ���� Macroeconomic Fundamentals ������������������������������������������������������������������������������������������
  q('eco-macro-basics', 1, 'GDP measures:', ['Total output in an economy', 'Tax revenue', 'Population', 'Savings'], 0, 'GDP is aggregate output.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-macro-basics', 2, 'Inflation is:', ['A sustained rise in the price level', 'A fall in output', 'Unemployment', 'Trade'], 0, 'Inflation erodes purchasing power.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('eco-macro-basics', 3, 'Unemployment means:', ['People seeking work who cannot find it', 'People on holiday', 'Retirees', 'Children'], 0, 'Jobless-and-searching defines unemployment.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-macro-basics', 4, 'Real GDP differs from nominal GDP by:', ['Adjusting for inflation', 'Adding taxes', 'Removing services', 'Doubling exports'], 0, 'Real values are inflation-adjusted.', { knowledge: 1, reasoning: 1 }, 35),
  q('eco-macro-basics', 5, 'A country\'s nominal GDP grows 8% while inflation is 5%. Real growth is:', ['3%', '8%', '13%', '5%'], 0, '8 �� 5 = 3% real growth (approx.).', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  // ���� Fiscal & Monetary Policy ����������������������������������������������������������������������������������������������
  q('eco-fiscal-monetary', 1, 'Fiscal policy uses:', ['Government spending and taxes', 'Interest rates only', 'Exchange rates', 'Tariffs only'], 0, 'Fiscal tools are budget-side.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-fiscal-monetary', 2, 'Central banks mainly use:', ['Interest rates', 'Income taxes', 'Import quotas', 'Subsidies'], 0, 'Monetary policy steers rates.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-fiscal-monetary', 3, 'Raising interest rates typically:', ['Slows borrowing and inflation', 'Boosts spending', 'Lowers unemployment instantly', 'Raises GDP'], 0, 'Tighter money cools demand.', { knowledge: 1, reasoning: 1 }, 35),
  q('eco-fiscal-monetary', 4, 'An expansionary budget deficit:', ['Injects demand into the economy', 'Always causes deflation', 'Removes demand', 'Shrinks GDP'], 0, 'Spending beyond revenue stimulates demand.', { knowledge: 1, reasoning: 1 }, 40),
  q('eco-fiscal-monetary', 5, 'A central bank cuts rates to 0 and the economy still stalls. The next tool is:', ['Quantitative easing', 'Higher taxes', 'Tighter regulation', 'Tariffs'], 0, 'QE expands money when rates hit zero.', { knowledge: 1, reasoning: 1, adaptability: 0.6 }, 50),
  // ���� International Economics ������������������������������������������������������������������������������������������������
  q('eco-international', 1, 'Comparative advantage means:', ['Producing at the lowest opportunity cost', 'Producing everything', 'The biggest output', 'The cheapest wages only'], 0, 'Opportunity cost drives trade patterns.', { knowledge: 1, reasoning: 1 }, 40),
  q('eco-international', 2, 'An appreciation of the domestic currency makes exports:', ['More expensive abroad', 'Cheaper abroad', 'Unchanged', 'Illegal'], 0, 'Stronger currency raises export prices.', { knowledge: 1, reasoning: 1 }, 40),
  q('eco-international', 3, 'A tariff is:', ['A tax on imports', 'A subsidy to imports', 'A quota', 'A currency'], 0, 'Tariffs tax imported goods.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-international', 4, 'A trade deficit means:', ['Imports exceed exports', 'Exports exceed imports', 'Balanced trade', 'No trade'], 0, 'Deficit = net importing.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-international', 5, 'A country devalues its currency. The most likely short-run effect on exports is:', ['They become cheaper and rise', 'They become more expensive', 'No change', 'They disappear'], 0, 'Weak currency boosts export competitiveness.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Public Economics & Behavioural Insights ����������������������������������������������������������������
  q('eco-public-choice', 1, 'An externality is:', ['A cost or benefit affecting third parties', 'A tax', 'A subsidy', 'A tariff'], 0, 'Externalities spill beyond transactions.', { knowledge: 1, memory: 0.8 }, 30),
  q('eco-public-choice', 2, 'Pollution is a:', ['Negative externality', 'Public good', 'Merit good', 'Normal good'], 0, 'Pollution harms bystanders.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('eco-public-choice', 3, 'Public goods are:', ['Non-excludable and non-rival', 'Excludable only', 'Rival only', 'Private'], 0, 'Lighthouse-style goods define public goods.', { knowledge: 1, memory: 0.8 }, 35),
  q('eco-public-choice', 4, 'A carbon tax internalises pollution by:', ['Pricing the externality', 'Banning all production', 'Subsidising polluters', 'Doing nothing'], 0, 'Pigouvian taxes align private and social cost.', { knowledge: 1, reasoning: 1 }, 40),
  impossible('eco-public-choice', 'Two firms pollute a river; neither cleans up. Build the game-theoretic model of this externality, show why voluntary agreements fail, compare the policy instruments (Pigouvian tax, cap-and-trade, liability rules) under uncertainty, and specify when each instrument dominates.', 'A complete answer formalises the prisoner\'s dilemma / public-goods payoff structure, demonstrates the free-rider and holdout logic of voluntary agreement, compares taxes, cap-and-trade and liability under uncertainty (including a Weitzman-style price-versus-quantity argument), and states the conditions under which each dominates.', 'game-theoretic-modelling-and-policy-comparison', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const economics: R1SeedDomain = {
  slug: 'economics',
  stages: [
    st(1, 'Markets', 'Supply, demand and elasticity.'),
    st(2, 'Firms & Competition', 'Production, costs and market structures.'),
    st(3, 'The Whole Economy', 'Macro fundamentals and policy.'),
    st(4, 'Global & Public Economics', 'Trade and public policy.'),
  ],
  skills: ecoSkills,
  questions: ecoQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const finSkills = [
  sk('fin-accounting-basics', 'Accounting Basics', 'The accounting equation, double entry and statements.', 1, 1),
  sk('fin-financial-statements', 'Financial Statements', 'Reading balance sheets, income statements and cash flow.', 1, 2),
  sk('fin-time-value', 'Time Value of Money', 'Interest, present value and compounding.', 2, 1),
  sk('fin-investment', 'Investment Fundamentals', 'Stocks, bonds, diversification and risk.', 2, 2),
  sk('fin-valuation', 'Valuation & Analysis', 'Ratios, valuation and financial analysis.', 3, 1),
  sk('fin-risk', 'Risk & Insurance', 'Risk types, hedging and insurance.', 3, 2),
  sk('fin-budgeting', 'Budgeting & Cash Management', 'Budgets, working capital and forecasting.', 4, 1),
  sk('fin-ethics', 'Financial Ethics & Regulation', 'Conduct, conflicts and compliance.', 4, 2),
];

const finQuestions = [
  // ���� Accounting Basics ������������������������������������������������������������������������������������������������������������
  q('fin-accounting-basics', 1, 'The accounting equation is:', ['Assets = Liabilities + Equity', 'Assets = Equity �� Liabilities', 'Revenue = Cost + Profit', 'Cash = Sales + Debt'], 0, 'Assets balance against claims.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-accounting-basics', 2, 'Double-entry bookkeeping means every transaction:', ['Affects at least two accounts', 'Affects one account', 'Is cash only', 'Is avoided'], 0, 'Each entry has equal debits and credits.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-accounting-basics', 3, 'A business buys equipment with cash. Which accounts change?', ['Equipment (up) and cash (down)', 'Only cash', 'Only equipment', 'Revenue'], 0, 'Asset swap keeps the equation balanced.', { reasoning: 1, knowledge: 1 }, 35),
  q('fin-accounting-basics', 4, 'Revenue is recognised when:', ['Earned, regardless of cash timing', 'Cash arrives', 'The invoice is written only', 'The year ends'], 0, 'Accrual accounting matches earnings to effort.', { knowledge: 1, reasoning: 1 }, 40),
  q('fin-accounting-basics', 5, 'A company borrows 10,000 in cash. Liabilities rise 10,000 and assets rise 10,000. The equation:', ['Stays balanced', 'Breaks', 'Shows a loss', 'Doubles equity'], 0, 'Both sides rise equally.', { reasoning: 1, knowledge: 1, accuracy: 0.6 }, 40),
  // ���� Financial Statements ������������������������������������������������������������������������������������������������������
  q('fin-financial-statements', 1, 'A balance sheet shows:', ['Assets, liabilities and equity at a point in time', 'Revenue over a year', 'Cash inflows only', 'Employee salaries'], 0, 'The balance sheet is a snapshot.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-financial-statements', 2, 'An income statement reports:', ['Revenues and expenses over a period', 'Assets only', 'Cash only', 'Inventory'], 0, 'The P&L covers a period.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-financial-statements', 3, 'Gross profit equals:', ['Revenue �� cost of goods sold', 'Revenue �� all expenses', 'Cash �� debt', 'Assets �� equity'], 0, 'Gross profit strips direct costs.', { knowledge: 1, memory: 0.8 }, 35),
  q('fin-financial-statements', 4, 'A firm reports strong profit but weak operating cash flow. The most likely explanation is:', ['Revenue recognised before cash collected', 'Fraud only', 'The firm is perfect', 'No explanation'], 0, 'Accruals can diverge from cash.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  q('fin-financial-statements', 5, 'A company sells inventory on credit. Which statement is affected immediately?', ['Income statement and balance sheet', 'Only cash flow', 'Only the tax return', 'Nothing'], 0, 'Sales on credit hit P&L and BS; cash later.', { reasoning: 1, knowledge: 1 }, 45),
  // ���� Time Value of Money ��������������������������������������������������������������������������������������������������������
  q('fin-time-value', 1, 'Money today is worth:', ['More than the same amount later', 'Less than later', 'The same as later', 'Nothing'], 0, 'Interest makes present value higher.', { knowledge: 1, reasoning: 1 }, 30),
  q('fin-time-value', 2, '100 invested at 10% simple interest for 3 years grows to:', ['130', '133.1', '110', '300'], 0, '100 + 3�10 = 130.', { reasoning: 1, accuracy: 1 }, 40),
  q('fin-time-value', 3, 'Compound interest means interest:', ['Earns interest itself', 'Is fixed', 'Never applies', 'Is tax only'], 0, 'Compounding grows the base.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-time-value', 4, 'The higher the discount rate, the:', ['Lower the present value', 'Higher the present value', 'Same present value', 'Zero present value'], 0, 'Discounting shrinks future values.', { knowledge: 1, reasoning: 1 }, 35),
  q('fin-time-value', 5, 'A project pays 1,210 in two years. At a 10% discount rate, its present value is:', ['1,000', '1,210', '1,100', '900'], 0, '1210 / 1.1² = 1210 / 1.21 = 1,000.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 50),
  // ���� Investment Fundamentals ������������������������������������������������������������������������������������������������
  q('fin-investment', 1, 'A bond is:', ['A debt instrument paying interest', 'An ownership share', 'A bank account', 'Insurance'], 0, 'Bonds are loans to issuers.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-investment', 2, 'A stock represents:', ['Ownership in a company', 'A loan', 'A tax credit', 'A deposit'], 0, 'Equity is ownership.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('fin-investment', 3, 'Diversification reduces:', ['Idiosyncratic risk', 'Market risk', 'All risk to zero', 'Returns'], 0, 'Spreading holdings cuts firm-specific risk.', { knowledge: 1, reasoning: 1 }, 40),
  q('fin-investment', 4, 'Higher expected returns generally come with:', ['Higher risk', 'Lower risk', 'Guarantees', 'No risk'], 0, 'Risk-return trade-off holds.', { knowledge: 1, reasoning: 1 }, 35),
  q('fin-investment', 5, 'A portfolio of 30 unrelated stocks still moves with the market because:', ['Systematic risk remains', 'Diversification failed', 'Stocks are identical', 'Markets are closed'], 0, 'Market risk is undiversifiable.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Valuation & Analysis ������������������������������������������������������������������������������������������������������
  q('fin-valuation', 1, 'The P/E ratio is:', ['Price divided by earnings per share', 'Earnings divided by price', 'Price times earnings', 'Revenue divided by price'], 0, 'P/E compares price to earnings.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-valuation', 2, 'A company\'s current ratio is:', ['Current assets ÷ current liabilities', 'Sales ÷ assets', 'Debt ÷ equity', 'Profit ÷ sales'], 0, 'The current ratio tests liquidity.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-valuation', 3, 'A company with high debt relative to equity is:', ['Highly leveraged', 'Highly liquid', 'Profitable', 'Cash-rich'], 0, 'Leverage describes debt use.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('fin-valuation', 4, 'Return on equity measures:', ['Profit relative to shareholders\' equity', 'Cash relative to sales', 'Debt relative to assets', 'Tax relative to profit'], 0, 'ROE = net income / equity.', { knowledge: 1, memory: 0.8 }, 35),
  q('fin-valuation', 5, 'A firm\'s profit margin falls but ROE rises. The most plausible driver is:', ['Higher leverage', 'Lower sales', 'Higher tax', 'No change'], 0, 'Debt can lift ROE while margins fall.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Risk & Insurance ��������������������������������������������������������������������������������������������������������������
  q('fin-risk', 1, 'Pure risk involves:', ['Only the possibility of loss', 'Only gains', 'Guaranteed outcomes', 'No uncertainty'], 0, 'Pure risk offers no upside.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-risk', 2, 'Insurance works by:', ['Pooling many risks', 'Eliminating risk', 'Avoiding losses', 'Borrowing'], 0, 'Risk pooling smooths losses.', { knowledge: 1, reasoning: 1 }, 35),
  q('fin-risk', 3, 'A factory exports in foreign currency. The risk of exchange-rate moves can be hedged with:', ['Currency forwards', 'More inventory', 'Bigger staff', 'Longer shifts'], 0, 'Forwards fix future exchange rates.', { knowledge: 1, reasoning: 1 }, 40),
  q('fin-risk', 4, 'Deductibles exist to:', ['Share risk and reduce moral hazard', 'Raise premiums', 'Eliminate claims', 'Hide losses'], 0, 'Deductibles align incentives.', { reasoning: 1, knowledge: 1 }, 40),
  q('fin-risk', 5, 'A firm insures against fire but stops maintaining sprinklers after buying the policy. This is:', ['Moral hazard', 'Adverse selection', 'Diversification', 'Hedging'], 0, 'Insurance changes behaviour.', { reasoning: 1, knowledge: 1, memory: 0.6 }, 45),
  // ���� Budgeting & Cash Management ����������������������������������������������������������������������������������������
  q('fin-budgeting', 1, 'A budget is:', ['A plan for future income and spending', 'A tax return', 'A loan', 'A sales pitch'], 0, 'Budgets plan financial flows.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('fin-budgeting', 2, 'Working capital is:', ['Current assets �� current liabilities', 'Total debt', 'Net profit', 'Revenue'], 0, 'Working capital funds daily operations.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-budgeting', 3, 'A profitable company can still go bankrupt because of:', ['Cash-flow mismatches', 'High brand value', 'Low inventory', 'Small office'], 0, 'Profit �0� cash timing.', { reasoning: 1, knowledge: 1 }, 45),
  q('fin-budgeting', 4, 'Speeding up customer payments improves:', ['Cash flow', 'Profit margins', 'Taxes', 'Wages'], 0, 'Faster collections free cash.', { knowledge: 1, reasoning: 1 }, 35),
  q('fin-budgeting', 5, 'A retailer doubles inventory but sales stay flat. The likely effect is:', ['Tied-up cash and rising holding costs', 'More profit', 'Lower costs', 'No effect'], 0, 'Excess stock drains working capital.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Financial Ethics & Regulation ������������������������������������������������������������������������������������
  q('fin-ethics', 1, 'Insider trading is:', ['Trading on non-public information', 'Day trading', 'Index investing', 'Dollar-cost averaging'], 0, 'Material non-public information is off-limits.', { knowledge: 1, memory: 0.8 }, 30),
  q('fin-ethics', 2, 'A broker recommends a product because of a higher commission. This is a:', ['Conflict of interest', 'Good advice', 'Tax strategy', 'Market signal'], 0, 'Incentives distort advice.', { reasoning: 1, knowledge: 1 }, 35),
  q('fin-ethics', 3, 'Disclosure rules exist to:', ['Ensure investors have material information', 'Hide risks', 'Raise prices', 'Slow markets'], 0, 'Transparency protects markets.', { knowledge: 1, reasoning: 1 }, 35),
  q('fin-ethics', 4, 'An analyst overstates a company\'s prospects to keep its business. The violation is:', ['Misrepresentation', 'Hedging', 'Arbitrage', 'Diversification'], 0, 'Inflated research misleads investors.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('fin-ethics', 'A firm discovers its auditor\'s methodology overstated profit for three years. Construct the response framework: the accounting restatement obligations, the legal and reputational analysis, the sequencing of disclosures, and the internal controls that must change � with the exact ethical trade-offs at each step.', 'A complete answer covers restatement obligations (correctness, materiality), legal and reputational exposure, the proper sequencing of disclosures (auditor, board, regulators, then market), the internal control changes required, and an explicit analysis of the ethical trade-offs at each step (transparency versus market impact).', 'ethical-decision-framework-and-disclosure-design', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const finance: R1SeedDomain = {
  slug: 'finance-and-accounting',
  stages: [
    st(1, 'Foundations', 'Accounting basics and financial statements.'),
    st(2, 'Money & Markets', 'Time value and investment fundamentals.'),
    st(3, 'Analysis', 'Valuation, risk and insurance.'),
    st(4, 'Stewardship', 'Budgeting, ethics and regulation.'),
  ],
  skills: finSkills,
  questions: finQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const mktSkills = [
  sk('mkt-marketing-basics', 'Marketing Fundamentals', 'The 4 Ps, markets and value creation.', 1, 1),
  sk('mkt-consumer-behaviour', 'Consumer Behaviour', 'How buyers decide and what shapes choices.', 1, 2),
  sk('mkt-market-research', 'Market Research', 'Segmentation, targeting and insight gathering.', 2, 1),
  sk('mkt-branding', 'Branding & Positioning', 'Brand identity, positioning and differentiation.', 2, 2),
  sk('mkt-digital-marketing', 'Digital Marketing', 'SEO, paid media, email and analytics.', 3, 1),
  sk('mkt-content', 'Content & Social Media', 'Content strategy, storytelling and community.', 3, 2),
  sk('mkt-pricing', 'Pricing & Promotion', 'Pricing strategy and promotional tactics.', 4, 1),
  sk('mkt-marketing-ethics', 'Marketing Ethics & Measurement', 'Honest marketing, ROI and accountability.', 4, 2),
];

const mktQuestions = [
  // ���� Marketing Fundamentals ��������������������������������������������������������������������������������������������������
  q('mkt-marketing-basics', 1, 'The 4 Ps are:', ['Product, Price, Place, Promotion', 'People, Profit, Plan, Purpose', 'Price, Product, People, Paper', 'Process, People, Place, Price'], 0, 'The classic marketing mix.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-marketing-basics', 2, 'Marketing creates value by:', ['Satisfying customer needs profitably', 'Cutting prices only', 'Making more ads', 'Hiding products'], 0, 'Value is need-satisfaction.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-marketing-basics', 3, '"Place" in the mix refers to:', ['Distribution channels', 'The office address', 'Store colour', 'Country'], 0, 'Place = how products reach buyers.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mkt-marketing-basics', 4, 'A target market is:', ['The specific segment a brand serves', 'All consumers', 'Competitors', 'Suppliers'], 0, 'Targeting focuses scarce resources.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-marketing-basics', 5, 'A brand charges more for the same product. It must be competing on:', ['Non-price differentiation', 'Price only', 'Availability only', 'Nothing'], 0, 'Premium prices need perceived difference.', { reasoning: 1, knowledge: 1 }, 40),
  // ���� Consumer Behaviour ����������������������������������������������������������������������������������������������������������
  q('mkt-consumer-behaviour', 1, 'The purchase decision process begins with:', ['Problem recognition', 'Payment', 'Delivery', 'Recycling'], 0, 'Needs trigger the journey.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-consumer-behaviour', 2, 'Social proof influences buyers through:', ['Others\' actions and reviews', 'Prices', 'Store layout', 'Packaging only'], 0, 'People follow others\' choices.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-consumer-behaviour', 3, 'A loyalty programme mainly builds:', ['Repeat behaviour and switching costs', 'Cheaper products', 'Fewer customers', 'Smaller stores'], 0, 'Loyalty raises retention.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-consumer-behaviour', 4, 'A customer abandons a cart because shipping doubles the total. The blocker is:', ['Perceived price unfairness', 'Slow website', 'Colour choice', 'Brand name'], 0, 'Unexpected costs derail purchases.', { reasoning: 1, knowledge: 1 }, 40),
  q('mkt-consumer-behaviour', 5, 'A brand sends a "3 items left in your cart" alert. This leverages:', ['Scarcity and urgency', 'Lower prices', 'Better quality', 'Social causes'], 0, 'Perceived scarcity accelerates decisions.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Market Research ����������������������������������������������������������������������������������������������������������������
  q('mkt-market-research', 1, 'Segmentation divides a market into:', ['Distinct groups with shared needs', 'Individual customers', 'Countries', 'Price bands only'], 0, 'Segments are meaningful groups.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-market-research', 2, 'A survey is a form of:', ['Primary research', 'Secondary research', 'Data entry', 'Sales'], 0, 'Surveys gather original data.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mkt-market-research', 3, 'A sample is representative when it:', ['Mirrors the target population', 'Is the whole population', 'Is tiny', 'Is convenient'], 0, 'Representative samples generalise.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-market-research', 4, 'A company asks only its happiest customers for feedback. The data is:', ['Biased', 'Perfect', 'Random', 'Official'], 0, 'Selection bias distorts insight.', { reasoning: 1, knowledge: 1 }, 40),
  q('mkt-market-research', 5, 'A brand segments by income, then by lifestyle. This is:', ['Multi-step segmentation', 'Over-segmentation', 'Undifferentiated marketing', 'Pricing'], 0, 'Layered criteria refine targeting.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Branding & Positioning ��������������������������������������������������������������������������������������������������
  q('mkt-branding', 1, 'Positioning defines:', ['How a brand is perceived relative to rivals', 'The logo', 'The price', 'The warehouse'], 0, 'Positioning occupies a mental slot.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-branding', 2, 'A brand promise is:', ['The consistent value customers expect', 'A legal contract', 'An invoice', 'A slogan only'], 0, 'Promises anchor brand trust.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mkt-branding', 3, 'Differentiation means:', ['Offering something rivals do not', 'Copying rivals', 'Lowering quality', 'Removing features'], 0, 'Difference drives choice.', { knowledge: 1, reasoning: 1 }, 30),
  q('mkt-branding', 4, 'Two brands claim "the best quality". This positioning fails because it:', ['Is undifferentiated', 'Is too cheap', 'Is illegal', 'Is niche'], 0, 'Identical claims differentiate nothing.', { reasoning: 1, knowledge: 1 }, 40),
  q('mkt-branding', 5, 'A luxury brand lowers prices sharply to chase volume. The most likely brand damage is:', ['Perceived exclusivity erodes', 'Quality rises', 'Costs fall', 'Nothing'], 0, 'Price signals status.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Digital Marketing ������������������������������������������������������������������������������������������������������������
  q('mkt-digital-marketing', 1, 'SEO improves:', ['Organic search visibility', 'Paid ads', 'Shipping', 'Salaries'], 0, 'SEO earns unpaid rankings.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-digital-marketing', 2, 'CTR is:', ['Click-through rate', 'Cash transfer rate', 'Customer test ratio', 'Content total rank'], 0, 'CTR measures clicks per impression.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-digital-marketing', 3, 'A/B testing compares:', ['Two versions of a page or ad', 'Two budgets', 'Two countries', 'Two brands'], 0, 'Experiments decide between variants.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-digital-marketing', 4, 'A landing page\'s main job is:', ['Converting visitors to one action', 'Showing everything', 'Playing videos', 'Collecting emails only'], 0, 'Focused pages convert best.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-digital-marketing', 5, 'An ad campaign shows 100,000 impressions and 2,000 clicks. The CTR is:', ['2%', '0.2%', '20%', '5%'], 0, '2,000/100,000 = 2%.', { reasoning: 1, knowledge: 1, accuracy: 1 }, 40),
  // ���� Content & Social Media ��������������������������������������������������������������������������������������������������
  q('mkt-content', 1, 'Content marketing aims to:', ['Attract customers with useful content', 'Sell directly only', 'Replace products', 'Block ads'], 0, 'Content builds value before the sale.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-content', 2, 'A brand\'s tone of voice should be:', ['Consistent across channels', 'Different every day', 'Angry', 'Silent'], 0, 'Consistency builds recognition.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mkt-content', 3, 'Engagement measures:', ['Interactions with content', 'Warehouse stock', 'Staff count', 'Store size'], 0, 'Likes, shares and comments signal engagement.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-content', 4, 'A brand replies to complaints publicly and helpfully. The effect is:', ['Trust and visible service', 'Fewer customers', 'Legal trouble', 'Nothing'], 0, 'Public responsiveness signals care.', { reasoning: 1, knowledge: 1 }, 40),
  q('mkt-content', 5, 'A video goes viral for the wrong reason, showing the brand negatively. The best response is:', ['Address it honestly and quickly', 'Ignore it', 'Delete all accounts', 'Blame users'], 0, 'Transparent crisis response limits damage.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Pricing & Promotion ��������������������������������������������������������������������������������������������������������
  q('mkt-pricing', 1, 'Penetration pricing means:', ['Entering low to gain share fast', 'Entering high', 'Matching rivals', 'Auctioning'], 0, 'Low entry prices win share.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-pricing', 2, 'A price skimming strategy:', ['Starts high, then lowers', 'Starts low, then raises', 'Stays flat', 'Ignores price'], 0, 'Skimming harvests early adopters.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-pricing', 3, 'Psychological pricing (e.g., 9.99) works by:', ['Making prices seem lower', 'Simplifying maths', 'Reducing taxes', 'Speeding delivery'], 0, 'Left-digit anchoring affects perception.', { knowledge: 1, reasoning: 1 }, 35),
  q('mkt-pricing', 4, 'A brand price-cuts to match a rival and profit falls. The better alternative may be:', ['Value differentiation', 'Endless discounting', 'Closing stores', 'Free products'], 0, 'Price wars erode value.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  q('mkt-pricing', 5, 'A subscription prices monthly at 9.99 but annual at 99. The annual option:', ['Looks cheaper per month and locks retention', 'Is always worse', 'Is illegal', 'Confuses all buyers'], 0, 'Per-month framing drives annual signups.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 45),
  // ���� Marketing Ethics & Measurement ����������������������������������������������������������������������������������
  q('mkt-marketing-ethics', 1, 'False advertising is:', ['Misleading claims to customers', 'Creative copy', 'A legal brand', 'Targeting'], 0, 'Deception is both unethical and illegal.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('mkt-marketing-ethics', 2, 'ROI in marketing measures:', ['Return relative to spend', 'Number of ads', 'Staff hours', 'Page count'], 0, 'ROI ties results to investment.', { knowledge: 1, memory: 0.8 }, 30),
  q('mkt-marketing-ethics', 3, 'An ad shows results that only the best customers achieved. The omission is:', ['Misleading selectivity', 'Clever targeting', 'Good design', 'Pricing'], 0, 'Cherry-picked proof misleads.', { reasoning: 1, knowledge: 1 }, 40),
  q('mkt-marketing-ethics', 4, 'Marketing to children with unhealthy food requires:', ['Extra care and restraint', 'More ads', 'No rules', 'Loud colours'], 0, 'Vulnerable audiences need protection.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('mkt-marketing-ethics', 'A campaign generates clicks but the product disappoints customers. Diagnose the metric system failure, redesign the KPI hierarchy around customer value rather than engagement, and specify the organisational changes (incentives, testing, governance) that make the new metrics stick.', 'A complete answer diagnoses the vanity-metric failure (clicks uncoupled from value), redesigns the KPI hierarchy around customer value (satisfaction, retention, lifetime value), and specifies organisational levers � incentive redesign, experimentation culture, governance of metric definitions � that make the new metrics durable.', 'metric-system-design-and-organisational-change', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const marketing: R1SeedDomain = {
  slug: 'marketing',
  stages: [
    st(1, 'Foundations', 'The marketing mix and value.'),
    st(2, 'Customers & Insight', 'Consumer behaviour and research.'),
    st(3, 'Brand & Digital', 'Positioning and digital channels.'),
    st(4, 'Growth & Integrity', 'Pricing, promotion and ethics.'),
  ],
  skills: mktSkills,
  questions: mktQuestions,
};

// ����������������������������������������������������������������������������������������������������������������������������������������������������������

const busSkills = [
  sk('bus-entrepreneurship', 'Entrepreneurship', 'Opportunity, venture creation and founders.', 1, 1),
  sk('bus-business-models', 'Business Models', 'Value propositions, revenue and unit economics.', 1, 2),
  sk('bus-strategy', 'Strategy & Competitive Advantage', 'Positioning, moats and strategic choices.', 2, 1),
  sk('bus-operations', 'Operations & Quality', 'Processes, supply chains and quality.', 2, 2),
  sk('bus-marketing-sales', 'Marketing & Sales', 'Go-to-market, funnels and customer acquisition.', 3, 1),
  sk('bus-finance', 'Business Finance', 'Funding, cash flow and financial decisions.', 3, 2),
  sk('bus-leadership', 'Leadership & Management', 'Teams, motivation and organisational culture.', 4, 1),
  sk('bus-ethics-csr', 'Ethics & Social Responsibility', 'Stakeholders, integrity and sustainability.', 4, 2),
];

const busQuestions = [
  // ���� Entrepreneurship ��������������������������������������������������������������������������������������������������������������
  q('bus-entrepreneurship', 1, 'An entrepreneur is someone who:', ['Identifies and acts on opportunities', 'Only invests money', 'Manages one task', 'Avoids risk entirely'], 0, 'Opportunity pursuit defines entrepreneurs.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-entrepreneurship', 2, 'A value proposition states:', ['The benefit a customer gets', 'The price only', 'The logo', 'The office'], 0, 'Value propositions articulate benefit.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-entrepreneurship', 3, 'A startup validates demand before building by:', ['Talking to and testing with customers', 'Building everything first', 'Hiring first', 'Advertising'], 0, 'Customer discovery precedes build.', { knowledge: 1, reasoning: 1 }, 40),
  q('bus-entrepreneurship', 4, 'A founder builds a product nobody asked for and it fails. The missing step was:', ['Market validation', 'More code', 'A better name', 'Faster launch'], 0, 'Validation prevents solution-seeking problems.', { reasoning: 1, knowledge: 1 }, 45),
  q('bus-entrepreneurship', 5, 'An inventor holds a strong patent but no customers. The most likely gap is:', ['No proven market demand', 'Too much patent', 'Weak branding only', 'Nothing'], 0, 'Patents alone do not create markets.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Business Models ����������������������������������������������������������������������������������������������������������������
  q('bus-business-models', 1, 'Revenue model describes:', ['How a business earns money', 'Its employees', 'Its office', 'Its mission'], 0, 'Revenue models define income sources.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-business-models', 2, 'A subscription model earns:', ['Recurring fees', 'One-off sales only', 'Ads only', 'Donations'], 0, 'Subscriptions repeat revenue.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-business-models', 3, 'Unit economics analyses:', ['Profit per unit sold', 'Total company value', 'Taxes', 'Office rent'], 0, 'Per-unit maths reveals viability.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-business-models', 4, 'A marketplace connects:', ['Buyers and sellers', 'Only employees', 'Only products', 'Only ads'], 0, 'Marketplaces intermediate exchange.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-business-models', 5, 'A business loses money on every sale but hopes to profit later. This only works if:', ['Customer lifetime value exceeds acquisition cost', 'Sales keep rising forever', 'Costs never fall', 'No competition exists'], 0, 'LTV > CAC justifies acquisition losses.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Strategy & Competitive Advantage ������������������������������������������������������������������������������
  q('bus-strategy', 1, 'A moat is:', ['A durable competitive advantage', 'A marketing campaign', 'A warehouse', 'A tax break'], 0, 'Moats defend profitability.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-strategy', 2, 'Cost leadership means:', ['Competing on lower cost structure', 'Charging the most', 'Spending the most', 'Cutting quality'], 0, 'Cost leaders win on price.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-strategy', 3, 'SWOT stands for:', ['Strengths, Weaknesses, Opportunities, Threats', 'Sales, Wages, Output, Taxes', 'Stocks, Wares, Offers, Targets', 'Skills, Wins, Options, Trends'], 0, 'SWOT frames strategic analysis.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-strategy', 4, 'A firm copying a rival\'s every move has:', ['No defensible strategy', 'A strong moat', 'Cost leadership', 'A niche'], 0, 'Imitation without advantage fails.', { reasoning: 1, knowledge: 1 }, 40),
  q('bus-strategy', 5, 'A market leader competes on price against a smaller niche player. The most likely outcome:', ['The leader erodes its margins while the niche keeps loyal buyers', 'The niche disappears', 'Both win big', 'The market closes'], 0, 'Price wars hurt the price-setter most.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Operations & Quality ������������������������������������������������������������������������������������������������������
  q('bus-operations', 1, 'A supply chain covers:', ['All steps from raw material to customer', 'Only the factory', 'Only the store', 'Only the ads'], 0, 'Supply chains span the whole flow.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-operations', 2, 'Lean operations aim to:', ['Eliminate waste', 'Add steps', 'Increase inventory', 'Slow lines'], 0, 'Lean removes non-value activity.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-operations', 3, 'Quality control checks:', ['Whether products meet standards', 'Salaries', 'Office décor', 'Brand colour'], 0, 'QC verifies conformance.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-operations', 4, 'A single supplier fails and production stops. The lesson is:', ['Diversify supply sources', 'Buy more ads', 'Hire more sellers', 'Ignore it'], 0, 'Supplier concentration creates risk.', { reasoning: 1, knowledge: 1 }, 40),
  q('bus-operations', 5, 'A factory doubles output by cutting inspections, then recalls half the batch. The trade-off misjudged was:', ['Quality versus speed', 'Price versus brand', 'Location versus cost', 'None'], 0, 'Skipping QC costs more later.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Marketing & Sales ������������������������������������������������������������������������������������������������������������
  q('bus-marketing-sales', 1, 'A sales funnel describes:', ['The journey from lead to customer', 'A warehouse layout', 'A pricing table', 'An org chart'], 0, 'Funnels map conversion stages.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-marketing-sales', 2, 'CAC is:', ['Customer acquisition cost', 'Cash accounting charge', 'Client approval code', 'Category average cost'], 0, 'CAC = cost per new customer.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-marketing-sales', 3, 'Lead qualification assesses:', ['Whether a prospect fits and can buy', 'Only the lead\'s name', 'The website', 'The invoice'], 0, 'Qualified leads convert better.', { knowledge: 1, reasoning: 1 }, 35),
  q('bus-marketing-sales', 4, 'A company generates many leads but few convert to paying customers. The weakest part is:', ['Conversion, between lead and sale', 'Lead volume', 'Brand name', 'Office hours'], 0, 'Funnel leaks matter more than top volume.', { reasoning: 1, knowledge: 1 }, 45),
  q('bus-marketing-sales', 5, 'A salesperson promises features the product lacks. The likely long-term effect is:', ['Returns, complaints and lost trust', 'Faster growth', 'Lower costs', 'No effect'], 0, 'Over-promising destroys retention.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Business Finance ��������������������������������������������������������������������������������������������������������������
  q('bus-finance', 1, 'Equity funding sells:', ['Ownership in the business', 'Bonds', 'Inventory', 'Copyrights'], 0, 'Equity trades ownership for capital.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-finance', 2, 'A business can run out of cash while profitable because:', ['Cash timing differs from profit', 'Profits are too big', 'Taxes are low', 'Sales are slow only'], 0, 'Cash flow is a timing story.', { reasoning: 1, knowledge: 1 }, 45),
  q('bus-finance', 3, 'Burn rate is:', ['Cash spent per month', 'Annual profit', 'Inventory turnover', 'Employee count'], 0, 'Burn measures cash consumption.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-finance', 4, 'A startup with 6 months of runway and no revenue should:', ['Cut costs and seek funding', 'Spend faster', 'Ignore cash', 'Hire more'], 0, 'Runway management is survival.', { reasoning: 1, knowledge: 1 }, 40),
  q('bus-finance', 5, 'An investor offers money at 40% equity for early stage help. The founder accepting without comparing options most likely:', ['Gives away excessive ownership', 'Saves time perfectly', 'Avoids dilution', 'Wins'], 0, 'Undervalued rounds dilute founders.', { reasoning: 1, knowledge: 1, adaptability: 0.6 }, 50),
  // ���� Leadership & Management ������������������������������������������������������������������������������������������������
  q('bus-leadership', 1, 'Leadership mainly involves:', ['Influencing people toward goals', 'Filing paperwork', 'Only budgeting', 'Only hiring'], 0, 'Leadership mobilises people.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-leadership', 2, 'A manager who only gives orders and never listens likely faces:', ['Low engagement and turnover', 'Higher creativity', 'Perfect morale', 'No effects'], 0, 'Autocratic styles demotivate.', { reasoning: 1, knowledge: 1 }, 40),
  q('bus-leadership', 3, 'Delegation means:', ['Giving ownership of tasks', 'Doing everything yourself', 'Firing staff', 'Ignoring tasks'], 0, 'Delegation scales capacity.', { knowledge: 1, accuracy: 0.6 }, 30),
  q('bus-leadership', 4, 'A team member misses deadlines repeatedly but is skilled. The best first step is:', ['A clear conversation about expectations', 'Immediate firing', 'Ignoring it', 'Doing the work for them'], 0, 'Clarity precedes discipline.', { reasoning: 1, knowledge: 1 }, 45),
  q('bus-leadership', 5, 'A manager blames the team publicly for a failure the manager caused. The effect is:', ['Destroyed trust and psychological safety', 'Better performance', 'Higher loyalty', 'No effect'], 0, 'Blame cultures hide errors.', { reasoning: 1, knowledge: 1, adaptability: 0.8 }, 50),
  // ���� Ethics & Social Responsibility ����������������������������������������������������������������������������������
  q('bus-ethics-csr', 1, 'Stakeholders include:', ['Customers, employees, investors and community', 'Only shareholders', 'Only customers', 'Only regulators'], 0, 'Stakeholders are all affected parties.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-ethics-csr', 2, 'A company cuts costs by polluting a river. The cost borne by others is:', ['An externalised social cost', 'A tax saving', 'A wage increase', 'A brand gain'], 0, 'Externalities shift costs outward.', { reasoning: 1, knowledge: 1 }, 40),
  q('bus-ethics-csr', 3, 'CSR means:', ['Corporate social responsibility', 'Central sales revenue', 'Customer service rating', 'Capital share ratio'], 0, 'CSR is voluntary responsibility.', { knowledge: 1, memory: 0.8 }, 30),
  q('bus-ethics-csr', 4, 'A firm claims "green" values but secretly pollutes. The risk is:', ['Exposed hypocrisy and lost trust', 'Higher profits', 'Better hiring', 'No risk'], 0, 'Greenwashing backfires when exposed.', { reasoning: 1, knowledge: 1 }, 40),
  impossible('bus-ethics-csr', 'A supplier uses child labour. Construct the sourcing decision under uncertainty: the information you would gather, the remediation versus exit analysis, the stakeholder mapping, and the supply-chain governance changes that make the dilemma less likely to recur. Justify your recommendation with the trade-offs.', 'A complete answer specifies information gathering (audits, local interviews, supply-chain mapping), builds a remediation versus exit decision with costs and risks, maps stakeholders and their legitimate claims, and proposes governance changes (code of conduct, monitoring, escalation, worker voice), ending with a justified recommendation that acknowledges the trade-offs.', 'ethical-decision-making-under-uncertainty', { reasoning: 1, transfer: 1, independence: 1, curiosity: 0.7 }, 600),
];

export const business: R1SeedDomain = {
  slug: 'business-and-entrepreneurship',
  stages: [
    st(1, 'Starting Up', 'Entrepreneurship and business models.'),
    st(2, 'Competing', 'Strategy and operations.'),
    st(3, 'Growing', 'Marketing, sales and finance.'),
    st(4, 'Leading Responsibly', 'Leadership, ethics and stakeholders.'),
  ],
  skills: busSkills,
  questions: busQuestions,
};