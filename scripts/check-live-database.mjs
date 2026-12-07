import neo4j from 'neo4j-driver';
const driver=neo4j.driver(process.env.NEO4J_URI,neo4j.auth.basic(process.env.NEO4J_USERNAME,process.env.NEO4J_PASSWORD),{connectionTimeout:2000,connectionAcquisitionTimeout:2000,maxTransactionRetryTime:0});
let session;
try{await driver.verifyConnectivity();session=driver.session({database:process.env.NEO4J_DATABASE||'neo4j',defaultAccessMode:neo4j.session.READ});await session.run('RETURN 1 AS ready');}
catch{process.exitCode=1;}
finally{await session?.close();await driver.close();}
