plugins { java }

tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.release.set(8)
    options.compilerArgs.add("-Xlint:-options")
}

// Recette independante : ni JUnit, ni serveur, ni reseau.
val checks = sourceSets.create("checks") {
    compileClasspath += sourceSets.main.get().output
    runtimeClasspath += sourceSets.main.get().output
}
val commonChecks = tasks.register<JavaExec>("commonChecks") {
    group = "verification"
    dependsOn(checks.classesTaskName)
    classpath = checks.runtimeClasspath
    mainClass.set("shop.arcadialife.fk.common.CommonChecks")
}
tasks.check { dependsOn(commonChecks) }
tasks.test { dependsOn(commonChecks) }
