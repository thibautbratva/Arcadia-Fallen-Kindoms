plugins { java }

val panda = files(providers.gradleProperty("pandaJar").orElse(rootProject.layout.projectDirectory.file("../work/panda/cache/patched_1.8.8.jar").asFile.absolutePath))
dependencies {
    implementation(project(":common"))
    compileOnly(panda)
}
tasks.withType<JavaCompile>().configureEach {
    options.encoding = "UTF-8"
    options.release.set(8)
    options.compilerArgs.add("-Xlint:-options")
}
tasks.jar {
    archiveBaseName.set("ArcadiaGuard-PandaSpigot")
    from(project(":common").extensions.getByType<SourceSetContainer>()["main"].output)
}

val checks = sourceSets.create("checks") {
    compileClasspath += sourceSets.main.get().output + panda
    runtimeClasspath += sourceSets.main.get().output + panda
}
val guardChecks = tasks.register<JavaExec>("guardChecks") {
    group = "verification"
    dependsOn(checks.classesTaskName)
    classpath = checks.runtimeClasspath
    mainClass.set("shop.arcadialife.fk.guard.legacy.GuardChecks")
    val output = layout.buildDirectory.dir("guard-fixtures")
    doFirst { output.get().asFile.mkdirs() }
    args(output.get().asFile.absolutePath)
}
tasks.check { dependsOn(guardChecks) }
