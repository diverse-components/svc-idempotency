/**
 * Build Script - Create Lambda deployment package
 * 
 * This script creates a .zip file containing the Lambda function code
 * and its dependencies for deployment to AWS Lambda.
 */

import archiver from 'archiver';
import { createWriteStream, createReadStream } from 'fs';
import { readFile, mkdir, writeFile } from 'fs/promises';
import { createHash } from 'crypto';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = join(__dirname, '..');

// Configuration
const OUTPUT_DIR = join(rootDir, 'dist');
const OUTPUT_FILE = join(OUTPUT_DIR, 'lambda.zip');
const MANIFEST_FILE = join(OUTPUT_DIR, 'manifest.json');

/**
 * Calculate SHA256 hash of a file
 */
async function calculateHash(filePath) {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    const stream = createReadStream(filePath);
    
    stream.on('data', (data) => hash.update(data));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

/**
 * Create deployment package
 */
async function createDeploymentPackage() {
  console.log('📦 Creating Lambda deployment package...');
  
  try {
    // Create output directory
    await mkdir(OUTPUT_DIR, { recursive: true });
    
    // Create zip archive
    const output = createWriteStream(OUTPUT_FILE);
    const archive = archiver('zip', {
      zlib: { level: 9 } // Maximum compression
    });
    
    // Handle events
    output.on('close', async () => {
      const sizeInMB = (archive.pointer() / 1024 / 1024).toFixed(2);
      console.log(`✅ Package created: ${sizeInMB} MB`);
      
      // Calculate hash
      const hash = await calculateHash(OUTPUT_FILE);
      console.log(`🔐 SHA256: ${hash}`);
      
      // Read package.json for version
      const pkg = JSON.parse(await readFile(join(rootDir, 'package.json'), 'utf-8'));
      
      // Create manifest
      const manifest = {
        version: pkg.version,
        timestamp: new Date().toISOString(),
        sha256: hash,
        size: archive.pointer(),
        runtime: 'nodejs24.x',
        handler: 'src/index.handler'
      };
      
      await writeFile(MANIFEST_FILE, JSON.stringify(manifest, null, 2));
      console.log('✅ Manifest created');
      
      console.log('\n📋 Deployment Package Summary:');
      console.log(`   Version: ${manifest.version}`);
      console.log(`   Size: ${sizeInMB} MB`);
      console.log(`   Runtime: ${manifest.runtime}`);
      console.log(`   Handler: ${manifest.handler}`);
    });
    
    archive.on('error', (err) => {
      throw err;
    });
    
    archive.on('warning', (err) => {
      if (err.code === 'ENOENT') {
        console.warn('⚠️  Warning:', err);
      } else {
        throw err;
      }
    });
    
    // Pipe archive to output file
    archive.pipe(output);
    
    // Add source files
    console.log('  Adding src/ directory...');
    archive.directory(join(rootDir, 'src'), 'src');
    
    // Add node_modules (production dependencies only)
    console.log('  Adding node_modules...');
    archive.directory(join(rootDir, 'node_modules'), 'node_modules');
    
    // Add package.json
    console.log('  Adding package.json...');
    archive.file(join(rootDir, 'package.json'), { name: 'package.json' });
    
    // Finalize the archive
    await archive.finalize();
    
  } catch (error) {
    console.error('❌ Error creating deployment package:', error);
    process.exit(1);
  }
}

// Run the build
createDeploymentPackage();
