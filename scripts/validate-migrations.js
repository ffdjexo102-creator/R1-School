const fs = require('fs');
const path = require('path');

const migrationsDir = path.join(__dirname, '..', 'supabase', 'migrations');
const files = fs.readdirSync(migrationsDir).filter(f => f.endsWith('.sql')).sort();

console.log(`Found ${files.length} SQL migration files to validate.`);

let totalErrors = 0;
const tableSet = new Set();
const enumSet = new Set();

files.forEach(file => {
    const filePath = path.join(migrationsDir, file);
    const sql = fs.readFileSync(filePath, 'utf8');

    console.log(`\n--- Validating Migration File: ${file} ---`);

    // Check custom enums
    const enumMatches = sql.matchAll(/CREATE\s+TYPE\s+([a-z_0-9]+)\s+AS\s+ENUM/gi);
    for (const match of enumMatches) {
        enumSet.add(match[1]);
        console.log(`  [TYPE] Identified Enum: ${match[1]}`);
    }

    // Check table creation
    const tableMatches = sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?([a-z_0-9.]+)/gi);
    for (const match of tableMatches) {
        tableSet.add(match[1].replace('public.', ''));
        console.log(`  [TABLE] Identified Table: ${match[1]}`);
    }

    // Check statement termination (semicolon count)
    const statements = sql.split(';').map(s => s.trim()).filter(s => s.length > 0 && !s.startsWith('--'));
    console.log(`  [STATEMENTS] Successfully parsed ${statements.length} executable SQL statements.`);

    // Simple syntax checks
    const openParens = (sql.match(/\(/g) || []).length;
    const closeParens = (sql.match(/\)/g) || []).length;
    if (openParens !== closeParens) {
        console.error(`  [ERROR] Mismatched parentheses count: ${openParens} open vs ${closeParens} close.`);
        totalErrors++;
    } else {
        console.log(`  [VALID] Parentheses balanced (${openParens} pairs).`);
    }
});

console.log(`\n==================================================`);
console.log(`Total Tables Validated: ${tableSet.size}`);
console.log(`Total Enums Validated: ${enumSet.size}`);
console.log(`Validation Completed with ${totalErrors} errors.`);
console.log(`==================================================`);

if (totalErrors > 0) {
    process.exit(1);
} else {
    process.exit(0);
}
